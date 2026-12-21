import type { APIRoute } from "astro";
import { AGENDA_DETAILS_MAX, AGENDA_TITLE_MAX } from "../../../lib/agenda";
import { circleAccess, readJson, signedInUser } from "../../../lib/commons-access";
import { addAgendaItem, changeAgendaItem, getAgendaItem, getCircleBasics, getMeetingNote, listCircles } from "../../../lib/db";

// A circle's Agenda (Roadmap 8.1; Q8.1).
// POST { action: "add", circleId, title, details, important, urgent, meetingNoteId? }
//      Named roles and admins add straight to the Agenda; other circle members suggest an item,
//      which waits for a named role or an admin. meetingNoteId = added from those meeting notes.
//      alsoCircleIds (from meeting notes; named roles and admins only, Roadmap 8.6, Q8.7): the topic
//      is also suggested for those circles' Agendas, shown there "From <circle>" until their named
//      roles or an admin accept it.
// POST { action: "approve" | "decline" | "close" | "reopen" | "edit", id, ... }
//      Named roles and admins only. "edit" takes title, details, important, urgent.

const clean = (v: unknown, max: number) => String(v ?? "").trim().replace(/[ \t]+/g, " ").slice(0, max);

export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const action = String(body.action ?? "");

  if (action === "add") {
    const circleId = Number(body.circleId);
    const circle = Number.isInteger(circleId) && circleId > 0 ? await getCircleBasics(circleId) : null;
    if (!circle) return Response.json({ error: "Circle not found." }, { status: 404 });
    const access = await circleAccess(user, circle.id);
    if (!access.canView) {
      return Response.json({ error: "Only this circle’s members can add to its agenda." }, { status: 403 });
    }
    const title = clean(body.title, AGENDA_TITLE_MAX);
    if (!title) return Response.json({ error: "Please give the agenda item a title." }, { status: 400 });
    let meetingNoteId: number | null = null;
    if (body.meetingNoteId) {
      const note = await getMeetingNote(Number(body.meetingNoteId));
      if (!note || note.circle_id !== circle.id) {
        return Response.json({ error: "Those meeting notes aren’t this circle’s." }, { status: 400 });
      }
      meetingNoteId = note.id;
    }
    const alsoIds = [...new Set((Array.isArray(body.alsoCircleIds) ? body.alsoCircleIds : []).map(Number))].filter(
      (n) => Number.isInteger(n) && n > 0 && n !== circle.id,
    );
    if (alsoIds.length > 0 && (!access.canReview || !meetingNoteId)) {
      return Response.json(
        { error: "Only the circle’s named roles or an admin can suggest topics to other circles, from meeting notes." },
        { status: 403 },
      );
    }
    const active = new Map((await listCircles()).map((c) => [c.id, c]));
    const targets = alsoIds.map((n) => active.get(n)).filter((c): c is { id: number; name: string; slug: string } => !!c).slice(0, 40);
    if (targets.length !== alsoIds.length) return Response.json({ error: "One of those circles wasn’t found." }, { status: 400 });

    const status = access.canReview ? "open" : "suggested";
    const id = await addAgendaItem({
      circleId: circle.id,
      circleSlug: circle.slug,
      title,
      details: clean(body.details, AGENDA_DETAILS_MAX),
      important: body.important === true || body.important === "1" || body.important === "on",
      urgent: body.urgent === true || body.urgent === "1" || body.urgent === "on",
      status,
      source: meetingNoteId ? "notes" : "manual",
      meetingNoteId,
      actorId: user.id,
      actorName: user.display_name || user.email,
    });
    const shared: number[] = [];
    for (const t of targets) {
      shared.push(
        await addAgendaItem({
          circleId: t.id,
          circleSlug: t.slug,
          title,
          details: clean(body.details, AGENDA_DETAILS_MAX),
          important: body.important === true,
          urgent: body.urgent === true,
          status: "suggested",
          source: "notes",
          meetingNoteId,
          actorId: user.id,
          actorName: user.display_name || user.email,
          fromCircle: { id: circle.id, name: circle.name },
        }),
      );
    }
    return Response.json({ ok: true, id, status, shared });
  }

  if (!["approve", "decline", "close", "reopen", "edit"].includes(action)) {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }
  const item = await getAgendaItem(Number(body.id));
  if (!item) return Response.json({ error: "Agenda item not found." }, { status: 404 });
  const circle = await getCircleBasics(item.circle_id);
  const access = await circleAccess(user, item.circle_id);
  if (!circle || !access.canView) return Response.json({ error: "Agenda item not found." }, { status: 404 });
  if (!access.canReview) {
    return Response.json(
      { error: "Only the circle’s named roles (Leader, Delegate, Facilitator, Secretary) or an admin can do that." },
      { status: 403 },
    );
  }
  if ((action === "approve" || action === "decline") && item.status !== "suggested") {
    return Response.json({ error: "That suggestion was already handled." }, { status: 409 });
  }
  if (action === "close" && item.status !== "open") {
    return Response.json({ error: "Only items on the agenda can be taken off it." }, { status: 409 });
  }
  if (action === "reopen" && item.status !== "closed" && item.status !== "declined") {
    return Response.json({ error: "That item is already on the agenda or decided." }, { status: 409 });
  }
  let title: string | undefined;
  if (action === "edit") {
    title = clean(body.title, AGENDA_TITLE_MAX);
    if (!title) return Response.json({ error: "Please give the agenda item a title." }, { status: 400 });
  }
  await changeAgendaItem({
    item,
    action: action as "approve" | "decline" | "close" | "reopen" | "edit",
    actorId: user.id,
    circleSlug: circle.slug,
    title,
    details: action === "edit" ? clean(body.details, AGENDA_DETAILS_MAX) : undefined,
    important: action === "edit" ? body.important === true : undefined,
    urgent: action === "edit" ? body.urgent === true : undefined,
  });
  return Response.json({ ok: true });
};
