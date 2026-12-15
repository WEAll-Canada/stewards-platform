import type { APIRoute } from "astro";
import { getCommonsResource, reviewCommonsResource } from "../../../lib/db";
import { circleAccess, forbidden, notFound, readJson, signedInUser } from "../../../lib/commons-access";

/** Approve or decline a pending Commons item (circle leads and admins only). */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const decision = body.decision === "approved" ? "approved" : body.decision === "declined" ? "declined" : null;
  if (!decision) return Response.json({ error: "Choose approve or decline." }, { status: 400 });

  const row = await getCommonsResource(Number(body.id));
  if (!row) return notFound();
  const access = await circleAccess(user, row.circle_id);
  if (!access.canView) return notFound();
  if (!access.canReview) return forbidden("Only circle leads can approve or decline.");

  const result = await reviewCommonsResource(row.id, decision, user.id);
  if (!result.ok) return Response.json({ error: result.error }, { status: 409 });
  return Response.json({ ok: true });
};
