import type { APIRoute } from "astro";
import { addCommonsComment, deleteCommonsComment, getCommonsComment, getCommonsResource, getMentionTargets } from "../../../lib/db";
import { emailNotify } from "../../../lib/notify-email";
import { canSeeResource, circleAccess, forbidden, notFound, readJson, signedInUser } from "../../../lib/commons-access";

const MAX_COMMENT = 4000;
const MAX_MENTIONS = 20;

/**
 * Comment on a resource (Roadmap 6.6, Q6.7): any signed-in steward who can open it, by its privacy
 * setting. Public items are readable by anyone, but only signed-in stewards reach this route.
 * Body: { resourceId, body, mentions: number[] }. A mention only counts if "@Name" is in the text.
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const data = await readJson(request);
  if (data instanceof Response) return data;

  const row = await getCommonsResource(Number(data.resourceId));
  if (!row) return notFound();
  const access = await circleAccess(user, row.circle_id);
  if (!canSeeResource(row, access)) return notFound();
  if (row.is_folder) return Response.json({ error: "Folders don't have comments." }, { status: 400 });

  const body = String(data.body ?? "").trim();
  if (!body) return Response.json({ error: "Write a comment first." }, { status: 400 });
  if (body.length > MAX_COMMENT) {
    return Response.json({ error: `Comments can be up to ${MAX_COMMENT} characters.` }, { status: 400 });
  }

  const ids = [...new Set((Array.isArray(data.mentions) ? data.mentions : []).map(Number))]
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, MAX_MENTIONS);
  const targets = (await getMentionTargets(ids, row.circle_id)).filter((t) => body.includes(`@${t.name}`));
  const mentions = targets.map((t) => {
    const isAdmin = !!t.is_admin;
    const canSee = canSeeResource(row, {
      user: { id: t.id },
      canView: !!t.role || isAdmin,
      canReview: t.role === "lead" || isAdmin,
    });
    return { id: t.id, canSee };
  });

  const authorName = user.display_name || "A steward";
  const id = await addCommonsComment({
    resource: row,
    author: { id: user.id, name: authorName },
    body,
    mentions,
  });
  // Optional email (Roadmap 9.5), only to mentioned people who can open the item.
  await emailNotify({
    kind: "mentions",
    userIds: mentions.filter((m) => m.canSee && m.id !== user.id).map((m) => m.id),
    subject: `${authorName} mentioned you`,
    summary: `${authorName} mentioned you in a comment on “${row.title}” (${row.circle_name}).`,
    href: `/stewards/commons/${row.id}#comment-${id}`,
    origin: new URL(request.url).origin,
  });
  return Response.json({ ok: true, id });
};

/**
 * Delete a comment (Q6.10): its author, the circle's named roles (Leader, Delegate, Facilitator,
 * Secretary) or an admin. Body: { id }.
 */
export const DELETE: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const data = await readJson(request);
  if (data instanceof Response) return data;

  const comment = await getCommonsComment(Number(data.id));
  if (!comment) return notFound();
  const row = await getCommonsResource(comment.resource_id);
  if (!row) return notFound();
  const access = await circleAccess(user, row.circle_id);
  if (!canSeeResource(row, access)) return notFound();
  if (comment.user_id !== user.id && !access.canReview) {
    return forbidden("Only the person who wrote it, the circle's named roles or an admin can delete a comment.");
  }
  await deleteCommonsComment({ id: comment.id, resourceId: row.id, title: row.title, actorId: user.id });
  return Response.json({ ok: true });
};
