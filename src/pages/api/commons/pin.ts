import type { APIRoute } from "astro";
import { getCommonsResource, logActivity, setCommonsPinned } from "../../../lib/db";
import { circleAccess, forbidden, notFound, readJson, signedInUser } from "../../../lib/commons-access";

/**
 * Pin an item to the top of its folder, or unpin it (Roadmap 6.4).
 * Only the circle's named roles (Leader, Delegate, Facilitator, Secretary) and admins.
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const row = await getCommonsResource(Number(body.id));
  if (!row) return notFound();
  const access = await circleAccess(user, row.circle_id);
  if (!access.canView) return notFound();
  if (!access.canReview) return forbidden("Only the circle's named roles or an admin can pin items.");
  if (row.status !== "approved") return Response.json({ error: "Only approved items can be pinned." }, { status: 400 });

  const pinned = body.pinned !== false;
  await setCommonsPinned(row.id, pinned ? user.id : null);
  await logActivity({
    actorId: user.id,
    action: pinned ? "commons.pinned" : "commons.unpinned",
    subjectType: "commons_resource",
    subjectId: String(row.id),
    detail: row.title.slice(0, 200),
  });
  return Response.json({ ok: true, pinned });
};
