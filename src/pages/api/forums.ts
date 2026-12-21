import type { APIRoute } from "astro";
import { hasRole } from "../../lib/auth";
import { canConnectResourceToForum, canSeeResource, circleAccess, forbidden, notFound, readJson, signedInUser } from "../../lib/commons-access";
import {
  addChatLink,
  addForumReply,
  createForumThread,
  deleteChatLink,
  deleteForumPost,
  deleteForumThread,
  editForumPost,
  ensureForumSection,
  getChatLink,
  getCircleRole,
  getCommonsResource,
  getForum,
  getForumPost,
  getForumThread,
  getMentionTargets,
  listChatLinks,
  listForumsForResource,
  notifyForumPost,
  setForumPostHidden,
  setForumThreadHidden,
  setForumThreadSubscription,
  addResourceForumLink,
  countResourceForumLinks,
  removeResourceForumLink,
  updateForum,
  updateForumThread,
  type ForumRow,
  type ForumThreadRow,
  type StewardUser,
} from "../../lib/db";
import { emailNotify } from "../../lib/notify-email";
import {
  CHAT_LABEL_MAX,
  CHAT_LINKS_MAX,
  FORUM_DESCRIPTION_MAX,
  MENTIONS_MAX,
  RESOURCE_FORUM_LINKS_MAX,
  THREAD_TITLE_MAX,
  canSeeThreadVisibility,
  chatServiceName,
  cleanChatUrl,
  forumAccess,
  isThreadVisibility,
  threadAccess,
  type ForumAccess,
  type ThreadAccess,
  type ThreadVisibility,
} from "../../lib/forums";
import { RICH_TEXT_MAX, cleanRichText, richTextIsEmpty, richTextToPlain } from "../../lib/rich-text";

// Forums (client revisions 2026-12-21: one section per circle plus Alliance-wide; public or
// private threads). Every action is a POST with JSON:
//   create_thread  { forumId | circleId (null = Alliance-wide), title, html, visibility, mentions?, confirmMentions? }
//                                    circle members and admins (anyone in Alliance-wide)
//   reply          { threadId, html, mentions?, confirmMentions? }   anyone who can read the thread
//   update_thread  { threadId, title, visibility }                   the starter and moderators
//   subscribe      { threadId, on }                                  anyone who can read the thread
//   delete_thread  { threadId } / hide_thread / unhide_thread       moderators
//   edit_post      { postId, html }                                  the post's author and moderators
//   hide_post / unhide_post / delete_post { postId }                 moderators
//   update_forum   { id, description }                               moderators (a section's description)
//   add_chat_link  { circleId | forumId, label, url }                circle: named roles + admins; section: moderators
//   remove_chat_link { id }                                          the same people
//   connect_resource / disconnect_resource { resourceId, forumId, threadId? }  people who can edit that Commons item
// Moderators: the circle's leads in its section, site admins everywhere.
// @mentions: `mentions` is a list of steward ids; a mention counts only if "@Name" is in the text.
// In a private thread, mentioning someone who can't read it is refused with 409 { needsConfirm,
// outsiders } until the writer sends confirmMentions: true (or removes the mention).

const clean = (v: unknown, max: number) => String(v ?? "").trim().replace(/[ \t]+/g, " ").slice(0, max);
const ok = (extra: Record<string, unknown> = {}) => Response.json({ ok: true, ...extra });
const bad = (error: string) => Response.json({ error }, { status: 400 });

type Viewer = { id: number; isAdmin: boolean; circleRole: "member" | "lead" | null };

async function viewerFor(forum: ForumRow, user: StewardUser): Promise<Viewer> {
  const circleRole = forum.circle_id ? await getCircleRole(forum.circle_id, user.id) : null;
  return { id: user.id, isAdmin: hasRole(user, "admin"), circleRole };
}

async function loadForum(id: unknown, user: StewardUser): Promise<{ forum: ForumRow; access: ForumAccess } | Response> {
  const forum = await getForum(Number(id));
  if (!forum || !forum.is_section) return notFound();
  const access = forumAccess(forum, await viewerFor(forum, user));
  if (!access.canView) return notFound();
  return { forum, access };
}

async function loadThread(
  id: unknown,
  user: StewardUser,
): Promise<{ thread: ForumThreadRow; forum: ForumRow; viewer: Viewer; access: ThreadAccess } | Response> {
  const thread = await getForumThread(Number(id));
  if (!thread || thread.merged_into) return notFound();
  const forum = await getForum(thread.forum_id);
  if (!forum) return notFound();
  const viewer = await viewerFor(forum, user);
  const access = threadAccess(thread, forum, viewer);
  if (!access.canView) return notFound();
  return { thread, forum, viewer, access };
}

function cleanPost(html: unknown): string | Response {
  const raw = String(html ?? "");
  if (raw.length > RICH_TEXT_MAX * 2) return bad("That message is too long.");
  const body = cleanRichText(raw).slice(0, RICH_TEXT_MAX);
  if (richTextIsEmpty(body)) return bad("Please write a message.");
  return body;
}

/**
 * The real @mentions in a post (only people whose "@Name" is in the text), each with whether they
 * can read a thread with this visibility in this section.
 */
async function mentionsFor(
  raw: unknown,
  bodyHtml: string,
  circleId: number | null,
  visibility: ThreadVisibility,
): Promise<{ id: number; name: string; canSee: boolean }[]> {
  const ids = [...new Set((Array.isArray(raw) ? raw : []).map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, MENTIONS_MAX);
  if (ids.length === 0) return [];
  const text = richTextToPlain(bodyHtml).replace(/\u00a0/g, " ");
  const targets = (await getMentionTargets(ids, circleId ?? 0)).filter((t) => t.name && text.includes(`@${t.name}`));
  return targets.map((t) => ({
    id: t.id,
    name: t.name,
    canSee: canSeeThreadVisibility(visibility, circleId, { isAdmin: !!t.is_admin, circleRole: t.role }),
  }));
}

/** 409 asking the writer to confirm mentioning people who can't read this private thread. */
function outsiderWarning(mentions: { name: string; canSee: boolean }[], sectionName: string): Response | null {
  const outsiders = mentions.filter((m) => !m.canSee).map((m) => m.name);
  if (outsiders.length === 0) return null;
  const who = outsiders.length === 1 ? outsiders[0] : `${outsiders.slice(0, -1).join(", ")} and ${outsiders[outsiders.length - 1]}`;
  return Response.json(
    {
      error: `${who} can’t see this private thread (only ${sectionName} members can). They’ll get a notice that they were mentioned, but not what you wrote. Remove the mention, or post anyway.`,
      needsConfirm: true,
      outsiders,
    },
    { status: 409 },
  );
}

export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const action = String(body.action ?? "");
  const origin = new URL(request.url).origin;
  const actorName = user.display_name || "A steward";

  if (action === "create_forum" || action === "archive_forum" || action === "unarchive_forum") {
    return bad("Each circle has one forum section now. Start a thread in it instead.");
  }

  if (action === "update_forum") {
    const loaded = await loadForum(body.id, user);
    if (loaded instanceof Response) return loaded;
    if (!loaded.access.canManage) return forbidden("Only the circle’s leads or an admin can change this section.");
    await updateForum({
      id: loaded.forum.id,
      title: loaded.forum.title,
      description: clean(body.description, FORUM_DESCRIPTION_MAX),
      visibility: "stewards",
      actorId: user.id,
    });
    return ok();
  }

  if (action === "create_thread") {
    let forumId: number | null = null;
    if (body.forumId !== undefined && body.forumId !== null && body.forumId !== "") {
      forumId = Number(body.forumId);
    } else {
      const circleId = body.circleId === null || body.circleId === "" || body.circleId === undefined ? null : Number(body.circleId);
      if (circleId !== null && (!Number.isInteger(circleId) || circleId <= 0)) return bad("Please choose a circle.");
      forumId = await ensureForumSection(circleId);
      if (!forumId) return bad("Please choose a circle.");
    }
    const loaded = await loadForum(forumId, user);
    if (loaded instanceof Response) return loaded;
    const { forum, access } = loaded;
    if (!access.canPost) {
      return forbidden(`Only members of ${forum.title} can start threads here. You can still reply to its public threads.`);
    }
    const title = clean(body.title, THREAD_TITLE_MAX);
    if (!title) return bad("Please give the thread a title.");
    const visibility = forum.circle_id === null ? "public" : String(body.visibility ?? "public");
    if (!isThreadVisibility(visibility)) return bad("Please choose public or private.");
    const html = cleanPost(body.html);
    if (html instanceof Response) return html;
    const mentions = await mentionsFor(body.mentions, html, forum.circle_id, visibility);
    if (!body.confirmMentions) {
      const warn = outsiderWarning(mentions, forum.title);
      if (warn) return warn;
    }
    const { id, postId } = await createForumThread({ forumId: forum.id, title, bodyHtml: html, actorId: user.id, visibility });
    const sent = await notifyForumPost({ threadId: id, postId, actorId: user.id, actorName, started: true, mentions });
    await emailNotify({
      kind: "forum_replies",
      userIds: sent.notified,
      subject: `New thread “${title}”`,
      summary: `${actorName} started “${title}” in ${forum.title}.`,
      href: `/stewards/forums/thread/${id}`,
      origin,
    });
    await emailNotify({
      kind: "mentions",
      userIds: sent.mentioned,
      subject: `${actorName} mentioned you`,
      summary: `${actorName} mentioned you in “${title}” (${forum.title}).`,
      href: `/stewards/forums/thread/${id}`,
      origin,
    });
    return ok({ id, href: `/stewards/forums/thread/${id}` });
  }

  if (
    action === "reply" ||
    action === "hide_thread" ||
    action === "unhide_thread" ||
    action === "delete_thread" ||
    action === "update_thread" ||
    action === "subscribe"
  ) {
    const loaded = await loadThread(body.threadId, user);
    if (loaded instanceof Response) return loaded;
    const { thread, forum, access } = loaded;

    if (action === "reply") {
      if (!access.canReply) return forbidden("This thread was hidden by a moderator.");
      const html = cleanPost(body.html);
      if (html instanceof Response) return html;
      const mentions = await mentionsFor(body.mentions, html, forum.circle_id, thread.visibility);
      if (!body.confirmMentions) {
        const warn = outsiderWarning(mentions, forum.title);
        if (warn) return warn;
      }
      const { id, notified, mentioned } = await addForumReply({
        threadId: thread.id,
        threadTitle: thread.title,
        bodyHtml: html,
        actorId: user.id,
        actorName,
        mentions,
      });
      const href = `/stewards/forums/thread/${thread.id}#post-${id}`;
      // Optional email (Roadmap 9.5) to the same people who got the bell notice.
      await emailNotify({
        kind: "forum_replies",
        userIds: notified,
        subject: `New reply in “${thread.title}”`,
        summary: `${actorName} replied in the forum thread “${thread.title}”.`,
        href,
        origin,
      });
      await emailNotify({
        kind: "mentions",
        userIds: mentioned,
        subject: `${actorName} mentioned you`,
        summary: `${actorName} mentioned you in “${thread.title}” (${forum.title}).`,
        href,
        origin,
      });
      return ok({ id });
    }

    if (action === "subscribe") {
      await setForumThreadSubscription(thread.id, user.id, !!body.on);
      return ok({ on: !!body.on });
    }

    if (action === "update_thread") {
      if (!access.canEdit) return forbidden("Only whoever started this thread, the circle’s leads or an admin can change it.");
      const title = clean(body.title ?? thread.title, THREAD_TITLE_MAX);
      if (!title) return bad("Please give the thread a title.");
      const visibility = forum.circle_id === null ? "public" : String(body.visibility ?? thread.visibility);
      if (!isThreadVisibility(visibility)) return bad("Please choose public or private.");
      await updateForumThread({ threadId: thread.id, title, visibility, actorId: user.id });
      return ok();
    }

    if (!access.canModerate) return forbidden("Only the circle’s leads or an admin can moderate this section.");
    if (action === "delete_thread") {
      await deleteForumThread({ threadId: thread.id, actorId: user.id, title: thread.title });
      return ok({ href: `/stewards/forums/${forum.id}` });
    }
    await setForumThreadHidden({ threadId: thread.id, hidden: action === "hide_thread", actorId: user.id, title: thread.title });
    return ok();
  }

  if (action === "edit_post" || action === "hide_post" || action === "unhide_post" || action === "delete_post") {
    const post = await getForumPost(Number(body.postId));
    if (!post) return notFound();
    const loaded = await loadThread(post.thread_id, user);
    if (loaded instanceof Response) return loaded;
    const { access } = loaded;
    if (action === "edit_post") {
      if (post.author_id !== user.id && !access.canModerate) return forbidden("You can only edit your own posts.");
      if (!access.canReply) return forbidden("This thread was hidden by a moderator.");
      const html = cleanPost(body.html);
      if (html instanceof Response) return html;
      await editForumPost({ postId: post.id, bodyHtml: html });
      return ok();
    }
    if (!access.canModerate) return forbidden("Only the circle’s leads or an admin can moderate posts.");
    if (action === "delete_post") {
      await deleteForumPost({ postId: post.id, actorId: user.id });
      return ok();
    }
    await setForumPostHidden({ postId: post.id, hidden: action === "hide_post", actorId: user.id });
    return ok();
  }

  if (action === "add_chat_link" || action === "remove_chat_link") {
    let owner: { circleId: number } | { forumId: number };
    let label = "";
    let linkId = 0;
    if (action === "remove_chat_link") {
      const link = await getChatLink(Number(body.id));
      if (!link) return notFound();
      owner = link.circle_id ? { circleId: link.circle_id } : { forumId: link.forum_id! };
      label = link.label;
      linkId = link.id;
    } else {
      owner = body.forumId ? { forumId: Number(body.forumId) } : { circleId: Number(body.circleId) };
    }
    if ("forumId" in owner) {
      const loaded = await loadForum(owner.forumId, user);
      if (loaded instanceof Response) return loaded;
      if (!loaded.access.canManage) return forbidden("Only the circle’s leads or an admin can change this section’s links.");
    } else {
      if (!Number.isInteger(owner.circleId) || owner.circleId <= 0) return notFound();
      const access = await circleAccess(user, owner.circleId);
      if (!access.canReview) return forbidden("Only the circle’s named roles or an admin can change its chat links.");
    }
    if (action === "remove_chat_link") {
      await deleteChatLink({ id: linkId, actorId: user.id, label });
      return ok();
    }
    const url = cleanChatUrl(body.url);
    if (!url) return bad("Please paste the chat’s full invite link, starting with https://");
    if ((await listChatLinks(owner)).length >= CHAT_LINKS_MAX) return bad("You can list up to six chat links.");
    const id = await addChatLink({
      circleId: "circleId" in owner ? owner.circleId : null,
      forumId: "forumId" in owner ? owner.forumId : null,
      label: clean(body.label, CHAT_LABEL_MAX) || chatServiceName(url),
      url,
      actorId: user.id,
    });
    return ok({ id });
  }

  if (action === "connect_resource" || action === "disconnect_resource") {
    const r = await getCommonsResource(Number(body.resourceId));
    if (!r) return notFound();
    const access = await circleAccess(user, r.circle_id);
    if (!canSeeResource(r, access)) return notFound();
    if (!canConnectResourceToForum(r, access)) return forbidden("Only people who can edit this item can connect it to a forum.");
    const forumId = Number(body.forumId);
    const threadId = body.threadId === null || body.threadId === "" || body.threadId === undefined ? null : Number(body.threadId);
    if (!Number.isInteger(forumId) || forumId <= 0) return bad("Please pick a forum.");
    if (action === "disconnect_resource") {
      await removeResourceForumLink({ resourceId: r.id, forumId, threadId, actorId: user.id, title: r.title });
      return ok();
    }
    if (!(await listForumsForResource(r.circle_id)).some((f) => f.id === forumId)) {
      return bad("Please pick this circle’s section or the Alliance-wide one.");
    }
    if (threadId !== null) {
      const thread = await getForumThread(threadId);
      if (!thread || thread.forum_id !== forumId || thread.hidden_at || thread.merged_into) return bad("Please pick a thread in that section.");
    }
    if ((await countResourceForumLinks(r.id)) >= RESOURCE_FORUM_LINKS_MAX) {
      return bad("An item can be connected to up to 20 forums and threads.");
    }
    await addResourceForumLink({ resourceId: r.id, forumId, threadId, actorId: user.id, title: r.title });
    return ok();
  }

  return bad("Unknown action.");
};
