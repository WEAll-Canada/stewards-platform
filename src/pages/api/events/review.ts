import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { canApproveEvent, getEventById, reviewEvent } from "../../../lib/db";

// Roadmap 5.3 / Q5.2: admins, or a named role of the event's circle, approve or decline it.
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

  const eventId = Number(body.eventId);
  const decision = String(body.decision ?? "");
  if (!Number.isFinite(eventId)) return Response.json({ error: "Missing event." }, { status: 400 });
  if (decision !== "approved" && decision !== "declined") {
    return Response.json({ error: "Choose approve or decline." }, { status: 400 });
  }

  const event = await getEventById(eventId);
  if (!event) return Response.json({ error: "Event not found." }, { status: 404 });
  if (!(await canApproveEvent(event.circle_id, { id: user.id, isAdmin: hasRole(user, "admin") }, event.pod_id))) {
    return Response.json(
      { error: "Only admins, this circle's roles or the pod's starter can approve this event." },
      { status: 403 },
    );
  }
  if (event.status !== "pending") {
    return Response.json({ error: "This event has already been reviewed." }, { status: 409 });
  }

  await reviewEvent({ eventId, decision, reviewerId: user.id });
  return Response.json({ ok: true, status: decision });
};
