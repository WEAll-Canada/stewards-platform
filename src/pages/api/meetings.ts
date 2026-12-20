import type { APIRoute } from "astro";
import { hasRole } from "../../lib/auth";
import {
  createUnscheduledMeetingNote,
  getCircleRole,
  getMeetingNote,
  getPodById,
  isPodMember,
  meetingNoteAccess,
  saveMeetingNote,
} from "../../lib/db";
import { readJson, signedInUser } from "../../lib/commons-access";
import { isMeetingType } from "../../lib/meeting-notes";
import { RICH_TEXT_MAX, cleanRichText } from "../../lib/rich-text";

// Meeting notes (Roadmap Phase 7; Q7.3, Q7.4).
// PUT  { id, html, baseUpdatedAt }: save edits (the notes page saves automatically). Circle members
//      (pod members and the starter, for pod notes) and admins.
// POST { action: "create", circleId | podId, title, date, type, visibility }: notes for a meeting
//      that wasn't scheduled as an event (the + on the circle page and pod cards). Same people.

export const PUT: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const id = Number(body.id);
  const note = Number.isInteger(id) && id > 0 ? await getMeetingNote(id) : null;
  if (!note) return Response.json({ error: "Notes not found." }, { status: 404 });
  const access = await meetingNoteAccess(note, { id: user.id, isAdmin: hasRole(user, "admin") });
  if (!access.canView) return Response.json({ error: "Notes not found." }, { status: 404 });
  if (!access.canEdit) {
    return Response.json(
      { error: note.circle_id ? "Only this circle’s members can edit its meeting notes." : "Only this pod’s members can edit its meeting notes." },
      { status: 403 },
    );
  }

  const raw = String(body.html ?? "");
  if (raw.length > RICH_TEXT_MAX * 2) return Response.json({ error: "These notes are too long to save. Please shorten them." }, { status: 400 });
  const html = cleanRichText(raw);
  if (html.length > RICH_TEXT_MAX * 2) return Response.json({ error: "These notes are too long to save. Please shorten them." }, { status: 400 });
  const base = typeof body.baseUpdatedAt === "string" && body.baseUpdatedAt ? body.baseUpdatedAt : null;

  const result = await saveMeetingNote({ id: note.id, html, actorId: user.id, baseUpdatedAt: base });
  if (!result.ok) {
    return Response.json(
      {
        error: `${result.conflict.updated_by_name ?? "Someone else"} saved these notes while you were writing.`,
        conflict: { ...result.conflict, body_html: cleanRichText(result.conflict.body_html) },
      },
      { status: 409 },
    );
  }
  return Response.json({ ok: true, updated_at: result.updated_at });
};

export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  if (String(body.action ?? "") !== "create") return Response.json({ error: "Unknown action." }, { status: 400 });

  const isAdmin = hasRole(user, "admin");
  const circleId = Number(body.circleId) || null;
  const podId = circleId ? null : Number(body.podId) || null;
  if (circleId) {
    const role = await getCircleRole(circleId, user.id);
    if (!role && !isAdmin) {
      return Response.json({ error: "Only this circle’s members can add its meeting notes." }, { status: 403 });
    }
  } else if (podId) {
    const pod = await getPodById(podId, user.id);
    if (!pod || pod.status !== "approved") return Response.json({ error: "Pod not found." }, { status: 404 });
    if (!isAdmin && pod.created_by !== user.id && !(await isPodMember(podId, user.id))) {
      return Response.json({ error: "Only this pod’s members can add its meeting notes." }, { status: 403 });
    }
  } else {
    return Response.json({ error: "Choose a circle or pod." }, { status: 400 });
  }

  const title = String(body.title ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  const date = String(body.date ?? "").trim();
  const type = String(body.type ?? "internal");
  const visibility = body.visibility === "stewards" ? "stewards" : "circle";
  if (!title) return Response.json({ error: "Please give the meeting a name." }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return Response.json({ error: "Please pick the meeting’s date." }, { status: 400 });
  }
  if (!isMeetingType(type)) return Response.json({ error: "Please pick the kind of meeting." }, { status: 400 });

  const id = await createUnscheduledMeetingNote({
    circleId,
    podId,
    title,
    date,
    type,
    visibility,
    actorId: user.id,
  });
  return Response.json({ ok: true, id, href: `/stewards/meetings/${id}` });
};
