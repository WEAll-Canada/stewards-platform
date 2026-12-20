// Meeting notes templates (Roadmap 4.4; decisions Q4.8–Q4.10). No SQL here.
//
// Every circle has one template per meeting type (Internal, External, Loose: the Phase 5 event
// types) and can add custom templates with its own name. Until a circle changes a standard
// template, the text below is used. Phase 7 makes notes from the matching template when a
// scheduled meeting starts (buildMeetingNotesHtml below), and adds "Save as template" to the
// notes editor.

export type MeetingType = "internal" | "external" | "loose";
export type TemplateKind = MeetingType | "custom";

export const MEETING_TYPES: { kind: MeetingType; label: string; help: string; html: string }[] = [
  {
    kind: "internal",
    label: "Internal meeting",
    help: "The circle's own meetings.",
    html: [
      "<h3>Check-in</h3><p>A word or a sentence from each person.</p>",
      "<h3>Agenda</h3><p>(The circle’s current agenda items will be filled in here.)</p>",
      "<h3>Discussion</h3><p></p>",
      "<h3>Decisions</h3><p>What did we consent to? Add each one to the Decision log.</p>",
      "<h3>Action items</h3><ul><li>Who does what, by when</li></ul>",
      "<h3>Check-out</h3><p></p>",
    ].join(""),
  },
  {
    kind: "external",
    label: "External meeting",
    help: "Meetings with partners or people outside the alliance.",
    html: [
      "<h3>Who was there</h3><ul><li>From the circle:</li><li>From outside:</li></ul>",
      "<h3>Purpose of the meeting</h3><p></p>",
      "<h3>What we shared</h3><p></p>",
      "<h3>What we heard</h3><p></p>",
      "<h3>Agreements and follow-ups</h3><ul><li>Who does what, by when</li></ul>",
    ].join(""),
  },
  {
    kind: "loose",
    label: "Loose meeting",
    help: "Informal gatherings, tea chats and pod meetups.",
    html: [
      "<h3>Who came</h3><p></p>",
      "<h3>What we talked about</h3><ul><li></li></ul>",
      "<h3>Ideas worth keeping</h3><p></p>",
      "<h3>Next time</h3><p></p>",
    ].join(""),
  },
];

export const MEETING_TYPE_LABELS: Record<TemplateKind, string> = {
  internal: "Internal meeting",
  external: "External meeting",
  loose: "Loose meeting",
  custom: "Custom",
};

/** The standard text for a meeting type ("" for custom templates). */
export function standardTemplate(kind: TemplateKind): string {
  return MEETING_TYPES.find((t) => t.kind === kind)?.html ?? "";
}

export function isMeetingType(value: string): value is MeetingType {
  return value === "internal" || value === "external" || value === "loose";
}

/** One saved template row, as db.ts returns it. */
export type TemplateRow = {
  id: number;
  kind: TemplateKind;
  name: string;
  body_html: string;
  updated_by_name: string | null;
  updated_at: string;
};

/** A template as shown to people: the three standard types first (saved or standard), then custom ones. */
export type CircleTemplate = {
  /** Saved row id; null for a standard type the circle hasn't changed. */
  id: number | null;
  kind: TemplateKind;
  label: string;
  html: string;
  usesStandard: boolean;
  updated_by_name: string | null;
  updated_at: string | null;
};

export function circleTemplates(rows: TemplateRow[]): CircleTemplate[] {
  const standard = MEETING_TYPES.map((t) => {
    const row = rows.find((r) => r.kind === t.kind);
    const saved = !!row && row.body_html.trim() !== "";
    return {
      id: row?.id ?? null,
      kind: t.kind,
      label: t.label,
      html: saved ? row!.body_html : t.html,
      usesStandard: !saved,
      updated_by_name: saved ? row!.updated_by_name : null,
      updated_at: saved ? row!.updated_at : null,
    };
  });
  const custom = rows
    .filter((r) => r.kind === "custom")
    .map((r) => ({
      id: r.id,
      kind: "custom" as const,
      label: r.name,
      html: r.body_html,
      usesStandard: false,
      updated_by_name: r.updated_by_name,
      updated_at: r.updated_at,
    }));
  return [...standard, ...custom];
}

/** Meeting notes in the Commons are plain text: turn them into simple rich text for a template. */
export function plainTextToTemplateHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${block.split("\n").map(esc).join("<br>")}</p>`)
    .join("");
}

// ---------------------------------------------------------------------------------------------
// Phase 7: notes made from events (Q7.1–Q7.4).

const escHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The event details put at the top of new notes (Q7.2). */
export type MeetingDetails = {
  title: string;
  /** Already formatted, e.g. "2026-12-21 17:00–18:00 UTC". */
  when: string;
  typeLabel: string;
  subLabel?: string;
  location?: string;
  going?: string[];
};

/**
 * Notes for one meeting: a "Meeting details" block filled from the event, then the template.
 * The result still goes through cleanRichText() before it's saved.
 */
export function buildMeetingNotesHtml(details: MeetingDetails, templateHtml: string): string {
  const loc = (details.location ?? "").trim();
  const where = /^https?:\/\//i.test(loc)
    ? `<a href="${escHtml(loc)}">${escHtml(loc)}</a>`
    : escHtml(loc);
  const going = details.going ?? [];
  const items = [
    `<li><strong>Meeting:</strong> ${escHtml(details.title)}</li>`,
    `<li><strong>When:</strong> ${escHtml(details.when)}</li>`,
    `<li><strong>Type:</strong> ${escHtml(details.typeLabel)}${details.subLabel ? ` · ${escHtml(details.subLabel)}` : ""}</li>`,
    loc ? `<li><strong>Where:</strong> ${where}</li>` : "",
    `<li><strong>Going:</strong> ${going.length ? escHtml(going.join(", ")) : "No RSVPs yet"}</li>`,
  ].join("");
  return `<h3>Meeting details</h3><ul>${items}</ul>${templateHtml}`;
}

/** Which notes a person sees: "circle" = members only, "stewards" = every steward (7.3). */
export type NotesVisibility = "circle" | "stewards";

/** An event's audience, as the notes' visibility (public events still get stewards-only notes). */
export function notesVisibilityFor(eventVisibility: string): NotesVisibility {
  return eventVisibility === "circle" ? "circle" : "stewards";
}

export const NOTES_VISIBILITY_LABELS: Record<NotesVisibility, string> = {
  circle: "Members only",
  stewards: "All stewards",
};

/**
 * Put the circle's open Agenda items into new notes (Q7.2, Phase 8): they replace the template's
 * agenda placeholder, or go just under its "Agenda" heading. Templates without one are left alone.
 */
export function fillAgendaSection(templateHtml: string, titles: string[]): string {
  if (titles.length === 0) return templateHtml;
  const list = `<ol>${titles.map((t) => `<li>${escHtml(t)}</li>`).join("")}</ol>`;
  const placeholder = /<p>\(The circle’s current agenda items will be filled in here\.\)<\/p>/;
  if (placeholder.test(templateHtml)) return templateHtml.replace(placeholder, list);
  const heading = /(<h3>\s*Agenda\s*<\/h3>)/i;
  if (heading.test(templateHtml)) return templateHtml.replace(heading, `$1${list}`);
  return templateHtml;
}
