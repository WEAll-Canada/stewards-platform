// Poll helpers (Roadmap 8.5; Q8.3, Q8.4, Q8.6, Q8.8). No SQL here — see db.ts.
import { getCircleRole, getMeetingNote, getMyPollAnswer, isPollRecipient, meetingNoteAccess } from "./db";
import type { PollAudience, PollKind, PollRow } from "./db";

export const POLL_KINDS: { key: PollKind; label: string }[] = [
  { key: "single", label: "Single choice (pick one)" },
  { key: "multiple", label: "Multiple choice (pick any)" },
  { key: "text", label: "Free text" },
];

export const POLL_AUDIENCES: { key: PollAudience; label: string; namedOnly: boolean }[] = [
  { key: "members", label: "This circle’s members", namedOnly: false },
  { key: "roles", label: "Everyone with a named role (Leaders, Delegates, Facilitators, Secretaries)", namedOnly: true },
  { key: "people", label: "Specific stewards", namedOnly: true },
  { key: "stewards", label: "All stewards", namedOnly: true },
];

export const POLL_QUESTION_MAX = 200;
export const POLL_DETAILS_MAX = 1000;
export const POLL_OPTION_MAX = 120;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 10;
export const POLL_TEXT_MAX = 1000;
export const POLL_PEOPLE_MAX = 200;

export const isPollKind = (v: string): v is PollKind => POLL_KINDS.some((k) => k.key === v);
export const isPollAudience = (v: string): v is PollAudience => POLL_AUDIENCES.some((a) => a.key === v);

export function pollKindLabel(kind: string): string {
  return POLL_KINDS.find((k) => k.key === kind)?.label ?? "Poll";
}

export function pollAudienceLabel(audience: string): string {
  return POLL_AUDIENCES.find((a) => a.key === audience)?.label ?? "";
}

/**
 * Who may add a poll to circle notes, and for whom (Q8.6): any circle member who can edit the
 * notes may poll the circle's members; only the circle's named roles and admins may poll anyone else.
 */
export function canUseAudience(audience: PollAudience, isNamedOrAdmin: boolean): boolean {
  return audience === "members" || isNamedOrAdmin;
}

export type PollAccess = {
  canViewResults: boolean;
  canAnswer: boolean;
  isRecipient: boolean;
  answered: boolean;
  canClose: boolean;
  myAnswer: { optionIds: number[]; text: string } | null;
};

/**
 * What this person can do with a poll (Q8.8): anyone who can read its meeting notes sees results
 * live, and so does each person asked once they've answered. Only the people asked answer, while
 * the poll is open. The creator, the circle's named roles and admins close or reopen it.
 */
export async function pollAccess(poll: PollRow, viewer: { id: number; isAdmin: boolean }): Promise<PollAccess> {
  const [recipient, myAnswer, role] = await Promise.all([
    isPollRecipient(poll.id, viewer.id),
    getMyPollAnswer(poll.id, viewer.id),
    getCircleRole(poll.circle_id, viewer.id),
  ]);
  let readsNotes = viewer.isAdmin || role !== null;
  if (!readsNotes && poll.meeting_note_id) {
    const note = await getMeetingNote(poll.meeting_note_id);
    if (note) readsNotes = (await meetingNoteAccess(note, viewer)).canView;
  }
  const answered = myAnswer !== null;
  return {
    canViewResults: readsNotes || (recipient && answered),
    canAnswer: recipient && poll.status === "open",
    isRecipient: recipient,
    answered,
    canClose: viewer.isAdmin || role === "lead" || (poll.created_by !== null && poll.created_by === viewer.id),
    myAnswer,
  };
}
