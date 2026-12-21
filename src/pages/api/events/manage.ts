import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../../lib/auth";
import { canManageEvent, getEventById, setEventState, updateEvent, userIsCircleMember } from "../../../lib/db";
import { isEventAudience, isEventSubLabel, isEventType } from "../../../lib/events";
import { formTimeToUtc, isValidTimeZone } from "../../../lib/timezones";

// Roadmap Phase 5c (Q5.9–Q5.11): edit, pause / resume or cancel / restore an event, for this
// meeting only or ("all") for every upcoming meeting in its series. Allowed for the event's
// creator and anyone who could approve it.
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
  const action = String(body.action ?? "");
  const scope = body.scope === "all" ? "all" : "one";
  if (!Number.isFinite(eventId)) return Response.json({ error: "Missing event." }, { status: 400 });
  if (!["edit", "pause", "resume", "cancel", "restore"].includes(action)) {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }

  const event = await getEventById(eventId);
  if (!event) return Response.json({ error: "Event not found." }, { status: 404 });
  const actor = { id: user.id, isAdmin: hasRole(user, "admin") };
  if (!(await canManageEvent(event, actor))) {
    return Response.json(
      { error: "Only the person who added this event, an admin, or the circle's roles can change it." },
      { status: 403 },
    );
  }
  if (event.cancelled_at && action !== "restore") {
    return Response.json({ error: "This event is cancelled. Restore it first." }, { status: 409 });
  }

  if (action !== "edit") {
    const count = await setEventState({ event, scope, action: action as "pause" | "resume" | "cancel" | "restore", actor });
    return Response.json({ ok: true, count });
  }

  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  // Time zones (2026-12-21): wall-clock times typed in `timeZone`, stored as UTC. Without a
  // zone the event keeps its saved one; times ending in "Z" are kept as is.
  const timeZone = String(body.timeZone ?? "").trim() || (event as { time_zone?: string }).time_zone || "UTC";
  if (!isValidTimeZone(timeZone)) {
    return Response.json({ error: "Choose a valid time zone." }, { status: 400 });
  }
  const startsAtRaw = String(body.startsAt ?? "").trim();
  const endsAtRaw = String(body.endsAt ?? "").trim();
  const startsAt = startsAtRaw ? (formTimeToUtc(startsAtRaw, timeZone) ?? "invalid") : "";
  const endsAt = endsAtRaw ? (formTimeToUtc(endsAtRaw, timeZone) ?? "invalid") : null;
  const location = String(body.location ?? "").trim();
  const visibility = String(body.visibility ?? "");
  const eventType = event.pod_id ? "loose" : String(body.eventType ?? "");
  const subLabel = String(body.subLabel ?? "");
  const circleId = body.circleId == null || body.circleId === "" ? null : Number(body.circleId);

  if (!title || !startsAt) {
    return Response.json({ error: "Title and start time are required." }, { status: 400 });
  }
  if (Number.isNaN(Date.parse(startsAt))) {
    return Response.json({ error: "Start time must be a valid date." }, { status: 400 });
  }
  if (endsAt && (Number.isNaN(Date.parse(endsAt)) || Date.parse(endsAt) < Date.parse(startsAt))) {
    return Response.json({ error: "End time must be after the start." }, { status: 400 });
  }
  if (!isEventAudience(visibility)) {
    return Response.json({ error: "Choose who can see this event." }, { status: 400 });
  }
  if (!isEventType(eventType)) return Response.json({ error: "Choose the type of meeting." }, { status: 400 });
  if (!isEventSubLabel(subLabel)) return Response.json({ error: "Invalid label." }, { status: 400 });
  if (circleId !== null && !Number.isFinite(circleId)) {
    return Response.json({ error: "Invalid circle." }, { status: 400 });
  }
  if (visibility === "circle" && !circleId) {
    return Response.json({ error: "Circle-members-only events need a circle." }, { status: 400 });
  }
  if (circleId && circleId !== event.circle_id && !actor.isAdmin && !(await userIsCircleMember(circleId, user.id))) {
    return Response.json({ error: "You can only move events to circles you belong to." }, { status: 403 });
  }

  const result = await updateEvent({
    event,
    scope,
    title: title.slice(0, 200),
    description: description.slice(0, 4000),
    startsAt,
    endsAt,
    timeZone,
    location: location.slice(0, 200),
    visibility,
    eventType,
    subLabel,
    circleId,
    actor,
  });
  return Response.json({ ok: true, count: result.count, status: result.status });
};
