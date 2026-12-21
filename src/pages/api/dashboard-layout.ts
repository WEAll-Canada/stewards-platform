import type { APIRoute } from "astro";
import { currentUser } from "../../lib/auth";
import { saveDashboardLayout } from "../../lib/db";
import { defaultDashboardLayout } from "../../lib/dashboard-panels";

// Roadmap 10.1: save the signed-in steward's dashboard layout.
// Body: { panels: [{ key, size: "narrow" | "wide", hidden }] } or { reset: true }.
// Each person can only change their own layout (it's keyed by the signed-in user).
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
  if (body.reset === true) {
    const panels = await saveDashboardLayout(user.id, defaultDashboardLayout());
    return Response.json({ ok: true, panels });
  }
  if (!Array.isArray(body.panels) || body.panels.length > 50) {
    return Response.json({ error: "Missing panels." }, { status: 400 });
  }
  const panels = await saveDashboardLayout(user.id, body.panels);
  return Response.json({ ok: true, panels });
};
