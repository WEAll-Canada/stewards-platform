import type { APIRoute } from "astro";
import { isHttpUrl, parseTags } from "../../lib/commons";
import { circleAccess, readJson, signedInUser } from "../../lib/commons-access";
import { addCommonsResource, listCommonsCircles } from "../../lib/db";

/**
 * Older alliance-wide "Knowledge Commons" route. Those items now live in the
 * Central Circle's Commons, so this adds a resource there.
 */
export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const title = String(body.title ?? "").trim().slice(0, 200);
  const summary = String(body.summary ?? "").trim().slice(0, 500);
  const url = String(body.url ?? "").trim().slice(0, 500);
  const bodyText = String(body.bodyText ?? "").trim().slice(0, 20000);

  if (!title) return Response.json({ error: "Title is required." }, { status: 400 });
  if (!url && !bodyText && !summary) {
    return Response.json({ error: "Add a link, summary, or notes." }, { status: 400 });
  }
  if (url && !isHttpUrl(url)) {
    return Response.json({ error: "Link must start with http:// or https://." }, { status: 400 });
  }

  const central = (await listCommonsCircles(user.id, true)).find((c) => c.slug === "central");
  if (!central) return Response.json({ error: "The Central Circle isn't set up yet." }, { status: 404 });
  const access = await circleAccess(user, central.id);
  if (!access.canView) {
    return Response.json({ error: "Only Central Circle members can add to this list." }, { status: 403 });
  }

  const id = await addCommonsResource({
    circleId: central.id,
    title,
    kind: url ? "link" : "document",
    url,
    summary,
    body: bodyText,
    tags: parseTags(String(body.tags ?? "")).join("|"),
    status: access.canReview ? "approved" : "pending",
    createdBy: user.id,
  });
  return Response.json({ ok: true, id });
};
