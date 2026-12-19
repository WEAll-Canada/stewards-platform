import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { createCircleByAdmin, logActivity } from "../../../lib/db";

export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  if (!hasRole(user, "admin")) {
    return Response.json({ error: "Only admins can create circles." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const leadUserIds = Array.isArray(body.leadUserIds)
    ? body.leadUserIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
    : [];

  const result = await createCircleByAdmin({
    name: String(body.name ?? ""),
    description: String(body.description ?? ""),
    colorToken: String(body.colorToken ?? ""),
    leadUserIds,
    parentId: body.parentId ? Number(body.parentId) : null,
    actorId: user.id,
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 400 });
  }

  await logActivity({
    actorId: user.id,
    action: "circle.created",
    subjectType: "circle",
    subjectId: String(result.id),
    detail: `Created circle “${result.name}” and assigned its Leader for setup.`,
  });

  return Response.json({ ok: true, id: result.id, slug: result.slug, name: result.name });
};
