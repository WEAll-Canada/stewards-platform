import type { APIRoute } from "astro";
import { currentUser } from "../../lib/auth";
import { listMyNotifications, markNotificationsRead } from "../../lib/db";

// Your own notices, newest first (the bell shows only the 8 newest). Optional ?q= filters by text.
export const GET: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  const q = (url.searchParams.get("q") ?? "").slice(0, 200);
  return Response.json({ notifications: await listMyNotifications(user.id, q) });
};

// Roadmap 5.10: mark one notification ({ id }) or all of them ({ all: true }) as read.
export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  if (body.all === true) {
    await markNotificationsRead(user.id, null);
    return Response.json({ ok: true });
  }
  const id = Number(body.id);
  if (!Number.isFinite(id)) return Response.json({ error: "Missing notification." }, { status: 400 });
  await markNotificationsRead(user.id, id);
  return Response.json({ ok: true });
};
