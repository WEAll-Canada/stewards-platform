import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { createNetworkUpdate, setNetworkUpdatePublished } from "../../../lib/db";

export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || !hasRole(user, "admin")) {
    return Response.json({ error: "Admin access required." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const action = String(body.action ?? "create");

  if (action === "create") {
    const result = await createNetworkUpdate({
      title: String(body.title ?? ""),
      body: String(body.body ?? ""),
      createdBy: user.id,
      publish: body.publish !== false && body.publish !== 0 && body.publish !== "0",
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ ok: true, id: result.id });
  }

  if (action === "set_published") {
    const id = Number(body.id);
    if (!Number.isFinite(id)) return Response.json({ error: "Missing update." }, { status: 400 });
    const result = await setNetworkUpdatePublished(id, Boolean(body.publish), user.id);
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ ok: true });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
};
