import type { APIRoute } from "astro";
import { hasRole } from "../../lib/auth";
import { canConnectResourceToForum, canSeeResource, circleAccess, forbidden, notFound, readJson, signedInUser } from "../../lib/commons-access";
import {
  addChatLink,
  addForumReply,
  createForum,
  createForumThread,
  deleteChatLink,
  editForumPost,
  getChatLink,
  getCircleRole,
  getCommonsResource,
  getForum,
  getForumPost,
  getForumThread,
  listChatLinks,
  listCircles,
  listForumsForResource,
  setForumArchived,
  setForumPostHidden,
  setForumThreadHidden,
  addResourceForumLink,
  countResourceForumLinks,
  removeResourceForumLink,
  updateForum,
  type ForumRow,
  type StewardUser,
} from "../../lib/db";
import { emailNotify } from "../../lib/notify-email";
import {
  CHAT_LABEL_MAX,
  CHAT_LINKS_MAX,
  FORUM_DESCRIPTION_MAX,
  FORUM_TITLE_MAX,
  RESOURCE_FORUM_LINKS_MAX,
  THREAD_TITLE_MAX,
  canCreateForum,
  chatServiceName,
  cleanChatUrl,
  forumAccess,
  isForumVisibility,
  type ForumAccess,
} from "../../lib/forums";
import { RICH_TEXT_MAX, cleanRichText, richTextIsEmpty } from "../../lib/rich-text";

// Forums (Roadmap 9.1, 9.2, 9.6; decisions Q9.1, Q9.2). Every action is a POST with JSON:
//   create_forum   { circleId | null, title, description, visibility }  admins (any or none); circle members (their circle)
//   update_forum   { id, title, description, visibility }               moderators and whoever made it
//   archive_forum / unarchive_forum { id }                              moderators
//   create_thread  { forumId, title, html }                             anyone who can see the forum
//   reply          { threadId, html }                                   anyone who can see the forum
//   edit_post      { postId, html }                                     the post's author
//   hide_post / unhide_post { postId }                                  moderators (the circle's named roles, admins)
//   hide_thread / unhide_thread { threadId }                            moderators
//   add_chat_link  { circleId | forumId, label, url }                   circle: named roles + admins; forum: its managers
//   remove_chat_link { id }                                             the same people
//   connect_resource / disconnect_resource { resourceId, forumId, threadId? }  people who can edit that Commons item
//                  (an item can be connected to several forums and threads, Q9.5)

const clean = (v: unknown, max: number) => String(v ?? "").trim().replace(/[ \t]+/g, " ").slice(0, max);
const ok = (extra: Record<string, unknown> = {}) => Response.json({ ok: true, ...extra });
const bad = (error: string) => Response.json({ error }, { status: 400 });

async function accessFor(forum: ForumRow, user: StewardUser): Promise<ForumAccess> {
  const circleRole = forum.circle_id ? await getCircleRole(forum.circle_id, user.id) : null;
  return forumAccess(forum, { id: user.id, isAdmin: hasRole(user, "admin"), circleRole });
}

async function loadForum(id: unknown, user: StewardUser): Promise<{ forum: ForumRow; access: ForumAccess } | Response> {
  const forum = await getForum(Number(id));
  if (!forum) return notFound();
  const access = await accessFor(forum, user);
  if (!access.canView) return notFound();
  return { forum, access };
}

function cleanPost(html: unknown): string | Response {
  const raw = String(html ?? "");
  if (raw.length > RICH_TEXT_MAX * 2) return bad("That message is too long.");
  const body = cleanRichText(raw).slice(0, RICH_TEXT_MAX);
  if (richTextIsEmpty(body)) return bad("Please write a message.");
  return body;
}

export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const isAdmin = hasRole(user, "admin");
  const action = String(body.action ?? "");

  if (action === "create_forum") {
    const circleId = body.circleId === null || body.circleId === "" || body.circleId === undefined ? null : Number(body.circleId);
    if (circleId !== null) {
      if (!Number.isInteger(circleId) || !(await listCircles()).some((c) => c.id === circleId)) return bad("Please choose a circle.");
    }
    const circleRole = circleId ? await getCircleRole(circleId, user.id) : null;
    if (!canCreateForum(circleId, { id: user.id, isAdmin, circleRole })) {
      return forbidden(
        circleId === null
          ? "Only admins can create forums for the whole alliance."
          : "Only members of this circle (or an admin) can create a forum for it.",
      );
    }
    const title = clean(body.title, FORUM_TITLE_MAX);
    if (!title) return bad("Please give the forum a name.");
    const visibility = String(body.visibility ?? "circle");
    if (!isForumVisibility(visibility)) return bad("Please choose who can see the forum.");
    const id = await createForum({
      circleId,
      title,
      description: clean(body.description, FORUM_DESCRIPTION_MAX),
      visibility,
      actorId: user.id,
    });
    return ok({ id, href: `/stewards/forums/${id}` });
  }

  if (action === "update_forum" || action === "archive_forum" || action === "unarchive_forum") {
    const loaded = await loadForum(body.id, user);
    if (loaded instanceof Response) return loaded;
    const { forum, access } = loaded;
    if (action === "update_forum") {
      if (!access.canManage) return forbidden("Only the circle’s named roles, an admin or whoever made this forum can change it.");
      const title = clean(body.title, FORUM_TITLE_MAX);
      if (!title) return bad("Please give the forum a name.");
      const visibility = String(body.visibility ?? forum.visibility);
      if (!isForumVisibility(visibility)) return bad("Please choose who can see the forum.");
      await updateForum({ id: forum.id, title, description: clean(body.description, FORUM_DESCRIPTION_MAX), visibility, actorId: user.id });
      return ok();
    }
    if (!access.canModerate) return forbidden("Only the circle’s named roles or an admin can archive a forum.");
    await setForumArchived({ id: forum.id, archived: action === "archive_forum", actorId: user.id, title: forum.title });
    return ok();
  }

  if (action === "create_thread") {
    const loaded = await loadForum(body.forumId, user);
    if (loaded instanceof Response) return loaded;
    if (!loaded.access.canPost) return forbidden("This forum is archived, so new threads can’t be started.");
    const title = clean(body.title, THREAD_TITLE_MAX);
    if (!title) return bad("Please give the thread a title.");
    const html = cleanPost(body.html);
    if (html instanceof Response) return html;
    const id = await createForumThread({ forumId: loaded.forum.id, title, bodyHtml: html, actorId: user.id });
    return ok({ id, href: `/stewards/forums/thread/${id}` });
  }

  if (action === "reply" || action === "hide_thread" || action === "unhide_thread") {
    const thread = await getForumThread(Number(body.threadId));
    if (!thread) return notFound();
    const loaded = await loadForum(thread.forum_id, user);
    if (loaded instanceof Response) return loaded;
    if (action === "reply") {
      if (!loaded.access.canPost) return forbidden("This forum is archived, so replies can’t be added.");
      if (thread.hidden_at && !loaded.access.canModerate) return forbidden("This thread was hidden by a moderator.");
      const html = cleanPost(body.html);
      if (html instanceof Response) return html;
      const actorName = user.display_name || "A steward";
      const { id, notified } = await addForumReply({
        threadId: thread.id,
        threadTitle: thread.title,
        bodyHtml: html,
        actorId: user.id,
        actorName,
      });
      // Optional email (Roadmap 9.5) to the same people who got the bell notice.
      await emailNotify({
        kind: "forum_replies",
        userIds: notified,
        subject: `New reply in “${thread.title}”`,
        summary: `${actorName} replied in the forum thread “${thread.title}”.`,
        href: `/stewards/forums/thread/${thread.id}#post-${id}`,
        origin: new URL(request.url).origin,
      });
      return ok({ id });
    }
    if (!loaded.access.canModerate) return forbidden("Only the circle’s named roles or an admin can hide threads.");
    await setForumThreadHidden({ threadId: thread.id, hidden: action === "hide_thread", actorId: user.id, title: thread.title });
    return ok();
  }

  if (action === "edit_post" || action === "hide_post" || action === "unhide_post") {
    const post = await getForumPost(Number(body.postId));
    if (!post) return notFound();
    const loaded = await loadForum(post.forum_id, user);
    if (loaded instanceof Response) return loaded;
    if (action === "edit_post") {
      if (post.author_id !== user.id) return forbidden("You can only edit your own posts.");
      if (!loaded.access.canPost) return forbidden("This forum is archived, so posts can’t be changed.");
      const html = cleanPost(body.html);
      if (html instanceof Response) return html;
      await editForumPost({ postId: post.id, bodyHtml: html });
      return ok();
    }
    if (!loaded.access.canModerate) return forbidden("Only the circle’s named roles or an admin can hide posts.");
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
      if (!loaded.access.canManage) return forbidden("Only the circle’s named roles, an admin or whoever made this forum can change its links.");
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
      return bad("Please pick one of this circle’s forums.");
    }
    if (threadId !== null) {
      const thread = await getForumThread(threadId);
      if (!thread || thread.forum_id !== forumId || thread.hidden_at) return bad("Please pick a thread in that forum.");
    }
    if ((await countResourceForumLinks(r.id)) >= RESOURCE_FORUM_LINKS_MAX) {
      return bad("An item can be connected to up to 20 forums and threads.");
    }
    await addResourceForumLink({ resourceId: r.id, forumId, threadId, actorId: user.id, title: r.title });
    return ok();
  }

  return bad("Unknown action.");
};
