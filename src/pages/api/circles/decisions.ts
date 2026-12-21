import type { APIRoute } from "astro";
import { circleAccess, readJson, signedInUser } from "../../../lib/commons-access";
import { getAgendaItem, addCircleDecision, getCircleBasics, getMeetingNote } from "../../../lib/db";
import { AGENDA_DETAILS_MAX, AGENDA_TITLE_MAX, decisionsHref, isRevisit, revisitDate } from "../../../lib/agenda";

// Insert decision (Roadmap 8.2, 8.3). From meeting notes or from the circle page (decisions made
// between meetings). The circle's named roles (Leader, Delegate, Facilitator, Secretary: the
// Secretary is the scribe, Q0.2/Q0.3) and admins.
// POST { circleId, title, detail, decidedAt?, revisit?, meetingNoteId?, agendaItemId? }
//   revisit: na, 1m, 3m, 6m, 1y, 3y, 5y (the revisit date is worked out from the decided date).
//   agendaItemId: the Agenda item it settles; that item is marked decided and links here.

export const POST: APIRoute = async ({ request }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;

  const circleId = Number(body.circleId);
  const circle = Number.isInteger(circleId) && circleId > 0 ? await getCircleBasics(circleId) : null;
  if (!circle) return Response.json({ error: "Missing circle." }, { status: 400 });
  const access = await circleAccess(user, circle.id);
  if (!access.canReview) {
    return Response.json(
      { error: "Only the circle’s named roles (Leader, Delegate, Facilitator, Secretary) or an admin can insert decisions." },
      { status: 403 },
    );
  }

  const title = String(body.title ?? "").trim().replace(/\s+/g, " ").slice(0, AGENDA_TITLE_MAX);
  const detail = String(body.detail ?? "").trim().slice(0, AGENDA_DETAILS_MAX);
  if (!title) return Response.json({ error: "Please say what was decided." }, { status: 400 });

  const revisit = String(body.revisit ?? "na");
  if (!isRevisit(revisit)) return Response.json({ error: "Please pick when to revisit it." }, { status: 400 });

  let meetingNoteId: number | null = null;
  let meetingDate: string | null = null;
  if (body.meetingNoteId) {
    const note = await getMeetingNote(Number(body.meetingNoteId));
    if (!note || note.circle_id !== circle.id) {
      return Response.json({ error: "Those meeting notes aren’t this circle’s." }, { status: 400 });
    }
    meetingNoteId = note.id;
    meetingDate = note.meeting_date;
  }

  let agendaItemId: number | null = null;
  if (body.agendaItemId) {
    const item = await getAgendaItem(Number(body.agendaItemId));
    if (!item || item.circle_id !== circle.id) {
      return Response.json({ error: "That agenda item isn’t this circle’s." }, { status: 400 });
    }
    if (item.status !== "open" && item.status !== "suggested") {
      return Response.json({ error: "That agenda item was already decided or taken off the agenda." }, { status: 409 });
    }
    agendaItemId = item.id;
  }

  const raw = String(body.decidedAt ?? "").trim();
  const decidedOn = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : (meetingDate ?? new Date().toISOString().slice(0, 10));
  const decidedAt = raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : `${decidedOn}T12:00:00Z`;
  if (Number.isNaN(Date.parse(decidedAt))) {
    return Response.json({ error: "Invalid decision date." }, { status: 400 });
  }
  const iso = new Date(decidedAt).toISOString().replace(/\.\d{3}Z$/, "Z");

  const id = await addCircleDecision({
    circleId: circle.id,
    title,
    detail,
    decidedAt: iso,
    createdBy: user.id,
    revisit,
    revisitOn: revisitDate(iso, revisit),
    meetingNoteId,
    agendaItemId,
  });
  return Response.json({ ok: true, id, href: decisionsHref(circle.slug, id) });
};
