import type { APIRoute } from "astro";
import { isHttpUrl } from "../../../lib/commons";
import { circleAccess, readJson, signedInUser } from "../../../lib/commons-access";
import { addCommonsResource } from "../../../lib/db";

/**
 * Older "add a resource" route from circle pages. Circle pages now share the Commons,
 * so this adds a Commons resource to that circle.
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const circleId = Number(body.circleId);
  const title = String(body.title ?? "").trim().slice(0, 200);
  const url = String(body.url ?? "").trim().slice(0, 500);
  const note = String(body.note ?? "").trim();

  if (!Number.isInteger(circleId) || circleId <= 0) return Response.json({ error: "Missing circle." }, { status: 400 });
  if (!title) return Response.json({ error: "Title is required." }, { status: 400 });
  if (url && !isHttpUrl(url)) {
    return Response.json({ error: "Link must start with http:// or https://." }, { status: 400 });
  }

  const access = await circleAccess(user, circleId);
  if (!access.canView) {
    return Response.json({ error: "Join this circle before adding resources." }, { status: 403 });
  }

  const id = await addCommonsResource({
    circleId,
    title,
    kind: url ? "link" : "document",
    url,
    summary: url ? note.slice(0, 500) : "",
    body: url ? "" : note.slice(0, 20000),
    tags: "",
    status: access.canReview ? "approved" : "pending",
    createdBy: user.id,
  });
  return Response.json({ ok: true, id });
};
