import type { APIRoute } from "astro";
import { hasRole } from "../../lib/auth";
import { readJson, signedInUser } from "../../lib/commons-access";
import {
  createPoll,
  getMeetingNote,
  getPoll,
  getPollResults,
  listPollOptions,
  listPollsForMeetingNote,
  meetingNoteAccess,
  savePollAnswer,
  setPollStatus,
} from "../../lib/db";
import { sendEmailBatch } from "../../lib/email";
import {
  POLL_DETAILS_MAX,
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  POLL_OPTION_MAX,
  POLL_PEOPLE_MAX,
  POLL_QUESTION_MAX,
  POLL_TEXT_MAX,
  canUseAudience,
  isPollAudience,
  isPollKind,
  pollAccess,
} from "../../lib/polls";

// Polls in meeting notes (Roadmap 8.5; Q8.3, Q8.4, Q8.6, Q8.8).
// GET  ?noteId=N : the notes' polls with live results, for people who can read those notes.
// GET  ?id=N     : one poll with results (if this person may see them).
// POST { action: "create", meetingNoteId, question, details, kind, anonymous, audience, peopleIds, options }
//      Anyone who can edit circle notes polls the circle's members; named roles and admins can also
//      poll everyone with a named role, picked stewards, or all stewards. Sends a message, a bell
//      notice and an email to each person asked.
// POST { action: "answer", id, optionIds | text }: the people asked, while it's open. Can be changed.
// POST { action: "close" | "reopen", id }: the creator, the circle's named roles and admins.

const clean = (v: unknown, max: number) => String(v ?? "").trim().replace(/[ \t]+/g, " ").slice(0, max);

async function pollPayload(pollId: number, viewer: { id: number; isAdmin: boolean }) {
  const poll = await getPoll(pollId);
  if (!poll) return null;
  const access = await pollAccess(poll, viewer);
  return {
    poll,
    access,
    results: access.canViewResults ? await getPollResults(poll) : null,
  };
}

export const GET: APIRoute = async ({ request, url }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const viewer = { id: user.id, isAdmin: hasRole(user, "admin") };

  const noteId = Number(url.searchParams.get("noteId"));
  if (Number.isInteger(noteId) && noteId > 0) {
    const note = await getMeetingNote(noteId);
    if (!note || !(await meetingNoteAccess(note, viewer)).canView) {
      return Response.json({ error: "Notes not found." }, { status: 404 });
    }
    const polls = await listPollsForMeetingNote(noteId);
    const out = [];
    for (const poll of polls) {
      out.push({
        id: poll.id,
        status: poll.status,
        kind: poll.kind,
        recipients: poll.recipient_count,
        results: await getPollResults(poll),
      });
    }
    return Response.json({ polls: out });
  }

  const id = Number(url.searchParams.get("id"));
  const data = Number.isInteger(id) && id > 0 ? await pollPayload(id, viewer) : null;
  if (!data || (!data.access.canViewResults && !data.access.isRecipient)) {
    return Response.json({ error: "Poll not found." }, { status: 404 });
  }
  return Response.json({
    id: data.poll.id,
    status: data.poll.status,
    kind: data.poll.kind,
    recipients: data.poll.recipient_count,
    results: data.results,
  });
};

export const POST: APIRoute = async ({ request, url }) => {
  const user = await signedInUser(request);
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const viewer = { id: user.id, isAdmin: hasRole(user, "admin") };
  const action = String(body.action ?? "");

  if (action === "create") {
    const note = await getMeetingNote(Number(body.meetingNoteId));
    if (!note) return Response.json({ error: "Notes not found." }, { status: 404 });
    const access = await meetingNoteAccess(note, viewer);
    if (!access.canView) return Response.json({ error: "Notes not found." }, { status: 404 });
    if (!note.circle_id || !note.circle_name) {
      return Response.json({ error: "Polls can be added to circle meeting notes." }, { status: 400 });
    }
    if (!access.canEdit) {
      return Response.json({ error: "Only this circle’s members can add a poll to its notes." }, { status: 403 });
    }
    const audience = String(body.audience ?? "members");
    if (!isPollAudience(audience)) return Response.json({ error: "Please choose who to ask." }, { status: 400 });
    // canSaveTemplate = the circle's named roles, or an admin (Q8.6).
    if (!canUseAudience(audience, access.canSaveTemplate)) {
      return Response.json(
        { error: "Only the circle’s named roles (Leader, Delegate, Facilitator, Secretary) or an admin can ask people outside the circle." },
        { status: 403 },
      );
    }
    const kind = String(body.kind ?? "single");
    if (!isPollKind(kind)) return Response.json({ error: "Please choose the kind of poll." }, { status: 400 });
    const question = clean(body.question, POLL_QUESTION_MAX);
    if (!question) return Response.json({ error: "Please write the question." }, { status: 400 });

    let options: string[] = [];
    if (kind !== "text") {
      const raw = Array.isArray(body.options) ? body.options : [];
      options = [...new Set(raw.map((o) => clean(o, POLL_OPTION_MAX)).filter(Boolean))];
      if (options.length < POLL_OPTIONS_MIN) return Response.json({ error: "Please give at least two choices." }, { status: 400 });
      if (options.length > POLL_OPTIONS_MAX) return Response.json({ error: "Please give at most ten choices." }, { status: 400 });
    }
    let peopleIds: number[] = [];
    if (audience === "people") {
      const raw = Array.isArray(body.peopleIds) ? body.peopleIds : [];
      peopleIds = [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
      if (peopleIds.length === 0) return Response.json({ error: "Please pick at least one steward to ask." }, { status: 400 });
      if (peopleIds.length > POLL_PEOPLE_MAX) return Response.json({ error: "Please pick at most 200 stewards." }, { status: 400 });
    }

    const created = await createPoll({
      circleId: note.circle_id,
      circleName: note.circle_name,
      meetingNoteId: note.id,
      question,
      details: clean(body.details, POLL_DETAILS_MAX),
      kind,
      anonymous: body.anonymous === true,
      audience,
      peopleIds,
      options,
      actorId: user.id,
      actorName: user.display_name || user.email,
      linkTemplate: `${url.origin}/stewards/polls/{id}`,
    });
    const link = `${url.origin}/stewards/polls/${created.id}`;
    const who = user.display_name || "A steward";
    const mail = await sendEmailBatch(
      created.emails.map((r) => ({
        to: r.email,
        subject: `${note.circle_name} poll: ${question}`.slice(0, 150),
        text:
          `Hi ${r.name},\n\n${who} would like your input before ${note.circle_name}’s meeting:\n\n` +
          `${question}\n\nPlease answer here (you’ll need to be signed in): ${link}\n\n— WeAll Canada stewards`,
      })),
    );
    return Response.json({
      ok: true,
      id: created.id,
      href: `/stewards/polls/${created.id}`,
      recipients: created.recipients,
      email: mail.ok ? mail.mode : "failed",
    });
  }

  if (!["answer", "close", "reopen"].includes(action)) return Response.json({ error: "Unknown action." }, { status: 400 });
  const poll = await getPoll(Number(body.id));
  if (!poll) return Response.json({ error: "Poll not found." }, { status: 404 });
  const access = await pollAccess(poll, viewer);
  if (!access.canViewResults && !access.isRecipient) return Response.json({ error: "Poll not found." }, { status: 404 });

  if (action === "answer") {
    if (!access.isRecipient) return Response.json({ error: "Only the people asked can answer this poll." }, { status: 403 });
    if (poll.status !== "open") return Response.json({ error: "This poll is closed." }, { status: 409 });
    let optionIds: number[] = [];
    let text = "";
    if (poll.kind === "text") {
      text = String(body.text ?? "").trim().slice(0, POLL_TEXT_MAX);
      if (!text) return Response.json({ error: "Please write your answer." }, { status: 400 });
    } else {
      const valid = new Set((await listPollOptions(poll.id)).map((o) => o.id));
      const raw = Array.isArray(body.optionIds) ? body.optionIds : [];
      optionIds = [...new Set(raw.map(Number))].filter((n) => valid.has(n));
      if (optionIds.length === 0) return Response.json({ error: "Please pick an answer." }, { status: 400 });
      if (poll.kind === "single" && optionIds.length > 1) {
        return Response.json({ error: "Please pick just one answer." }, { status: 400 });
      }
    }
    await savePollAnswer({ pollId: poll.id, userId: user.id, optionIds, text });
    return Response.json({ ok: true, results: await getPollResults(poll) });
  }

  if (!access.canClose) {
    return Response.json(
      { error: "Only the person who added the poll, the circle’s named roles or an admin can do that." },
      { status: 403 },
    );
  }
  await setPollStatus({ pollId: poll.id, status: action === "close" ? "closed" : "open", actorId: user.id, question: poll.question });
  return Response.json({ ok: true });
};
