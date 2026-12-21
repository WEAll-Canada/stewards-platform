import type { APIRoute } from "astro";
import { currentUser, hasRole } from "../../lib/auth";
import { createEvent, getPodById, podIsClosed, userIsCircleMember } from "../../lib/db";
import {
  MAX_OCCURRENCES,
  MAX_REPEAT_DAYS,
  isEventAudience,
  isEventSubLabel,
  isEventType,
  isRepeatRule,
  repeatOccurrences,
} from "../../lib/events";
import { formTimeToUtc, isValidTimeZone, utcToZonedWallTime } from "../../lib/timezones";

export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  if (!hasRole(user, "admin") && !hasRole(user, "circle_lead") && !hasRole(user, "steward")) {
    return Response.json({ error: "Not allowed." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  // Time zones (2026-12-21): the form sends wall-clock times ("2026-12-21T14:00") and the zone
  // they were typed in; they are stored as UTC. Times that already end in "Z" are kept as is.
  const timeZoneRaw = String(body.timeZone ?? "").trim() || "UTC";
  if (!isValidTimeZone(timeZoneRaw)) {
    return Response.json({ error: "Choose a valid time zone." }, { status: 400 });
  }
  const timeZone = timeZoneRaw;
  const startsAtRaw = String(body.startsAt ?? "").trim();
  const endsAtRaw = String(body.endsAt ?? "").trim();
  const startsAt = startsAtRaw ? (formTimeToUtc(startsAtRaw, timeZone) ?? "invalid") : "";
  const endsAt = endsAtRaw ? (formTimeToUtc(endsAtRaw, timeZone) ?? "invalid") : null;
  const location = String(body.location ?? "").trim();
  const visibility = String(body.visibility ?? "");
  const podId = body.podId == null || body.podId === "" ? null : Number(body.podId);
  // A pod meeting is always a Loose meeting (5.4).
  const eventType = podId !== null ? "loose" : String(body.eventType ?? "");
  const subLabel = String(body.subLabel ?? "");
  const circleId = body.circleId == null || body.circleId === "" ? null : Number(body.circleId);
  const isAdmin = hasRole(user, "admin");
  const repeatRule = String(body.repeat ?? "");
  const repeatUntil = String(body.repeatUntil ?? "").trim().slice(0, 10);

  if (!title || !startsAt) {
    return Response.json({ error: "Title and start time are required." }, { status: 400 });
  }
  if (Number.isNaN(Date.parse(startsAt))) {
    return Response.json({ error: "Start time must be a valid date." }, { status: 400 });
  }
  if (endsAt && Number.isNaN(Date.parse(endsAt))) {
    return Response.json({ error: "End time must be a valid date." }, { status: 400 });
  }
  if (endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
    return Response.json({ error: "End time must be after the start." }, { status: 400 });
  }
  if (!isEventAudience(visibility)) {
    return Response.json({ error: "Choose who can see this event." }, { status: 400 });
  }
  if (!isEventType(eventType)) {
    return Response.json({ error: "Choose the type of meeting." }, { status: 400 });
  }
  if (!isEventSubLabel(subLabel)) {
    return Response.json({ error: "Invalid label." }, { status: 400 });
  }
  if (circleId !== null && !Number.isFinite(circleId)) {
    return Response.json({ error: "Invalid circle." }, { status: 400 });
  }
  if (visibility === "circle" && !circleId) {
    return Response.json({ error: "Circle-members-only events need a circle." }, { status: 400 });
  }
  if (circleId && !isAdmin && !(await userIsCircleMember(circleId, user.id))) {
    return Response.json({ error: "You can only add events to circles you belong to." }, { status: 403 });
  }
  // Pod meetings (5.4, Q5.8): any steward can add one to an approved, open pod.
  if (podId !== null) {
    if (!Number.isFinite(podId)) return Response.json({ error: "Invalid pod." }, { status: 400 });
    const pod = await getPodById(podId);
    if (!pod || pod.status !== "approved") return Response.json({ error: "Pod not found." }, { status: 404 });
    if (podIsClosed(pod)) return Response.json({ error: "This pod is closed." }, { status: 409 });
  }

  // Repeating events (5.5, Q5.5): weekly, every 2 weeks or monthly, with an end date.
  let repeat: { rule: "weekly" | "biweekly" | "monthly"; until: string; later: { startsAt: string; endsAt: string | null }[] } | undefined;
  if (repeatRule) {
    if (!isRepeatRule(repeatRule)) return Response.json({ error: "Invalid repeat." }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(repeatUntil) || Number.isNaN(Date.parse(repeatUntil))) {
      return Response.json({ error: "Choose the date the repeats end." }, { status: 400 });
    }
    // The end date is a date in the event's own zone.
    if (repeatUntil < utcToZonedWallTime(startsAt, timeZone).slice(0, 10)) {
      return Response.json({ error: "The repeats must end after the first meeting." }, { status: 400 });
    }
    if (Date.parse(repeatUntil) - Date.parse(startsAt) > MAX_REPEAT_DAYS * 86400000) {
      return Response.json({ error: "Repeats can run for up to two years." }, { status: 400 });
    }
    const all = repeatOccurrences(startsAt, endsAt, repeatRule, repeatUntil, timeZone);
    if (all.length >= MAX_OCCURRENCES) {
      return Response.json(
        { error: `That would make more than ${MAX_OCCURRENCES - 1} meetings. Choose an earlier end date.` },
        { status: 400 },
      );
    }
    repeat = { rule: repeatRule, until: repeatUntil, later: all.slice(1) };
  }

  const created = await createEvent({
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
    podId,
    actor: { id: user.id, isAdmin },
    repeat,
  });
  return Response.json({ ok: true, id: created.id, status: created.status, count: created.count }, { status: 201 });
};
