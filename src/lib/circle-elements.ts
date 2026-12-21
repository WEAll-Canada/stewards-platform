// A circle page = "Circle details" + widgets (client revisions, 2026-12-21; migration 0056).
//
// Circle details can't be removed and always sit above the widgets: name, one-line purpose
// statement, colour mark, How to join, Created date, Subcircle of, Status (Active / Inactive) and
// "About this circle" (rich text with two trust-based approval boxes).
// Everything else is a widget the circle adds, removes and drags into order on its Edit page.
// Widget rows live in the `circle_elements` table (migrations 0029, 0030, 0056). Single widgets use
// their type as the key ("events", "resources"…); Text / Photo widgets use "text_<id>" and have a
// name (circle_elements.title). Older optional add-ons (Welcome statement, Authority, Policies…)
// are shown as Text / Photo widgets under their old name, so no circle loses its text.
// The retired Purpose/Aim & Domain data stays in circle_aims_domain and is no longer shown.

export type WidgetType = "text" | "events" | "meeting_notes" | "decisions" | "resources" | "forum" | "polls";

export type WidgetDef = {
  type: WidgetType;
  /** Name in the Add widget list (and the widget's heading, except Text / Photo). */
  label: string;
  help: string;
  /** Shown on every circle until the circle removes it. */
  defaultOn: boolean;
  /** Greyed out in the Add widget list; can't be added yet. */
  comingSoon?: boolean;
  /** Where it goes before the circle has chosen an order (lower first). */
  defaultRank: number;
};

/** Order = order in the Add widget list. */
export const WIDGETS: WidgetDef[] = [
  { type: "text", label: "Text / Photo", help: "Your own heading, text, links and pictures. Add as many as you like.", defaultOn: false, defaultRank: 20 },
  { type: "events", label: "Meetings & events", help: "The circle’s upcoming meetings and events.", defaultOn: true, defaultRank: 50 },
  { type: "meeting_notes", label: "Meeting notes", help: "Notes from each meeting, made from a template.", defaultOn: true, defaultRank: 51 },
  { type: "decisions", label: "Decision log", help: "Decisions the circle has made by consent, and its agenda.", defaultOn: true, defaultRank: 60 },
  { type: "resources", label: "Resources", help: "Documents, links and files the circle shares.", defaultOn: true, defaultRank: 70 },
  { type: "forum", label: "Forum", help: "Discussion threads and outside group chats for the circle.", defaultOn: false, defaultRank: 80 },
  { type: "polls", label: "Polls", help: "Gather feedback before a meeting.", defaultOn: false, comingSoon: true, defaultRank: 81 },
];

const WIDGET_BY_TYPE = new Map(WIDGETS.map((w) => [w.type, w]));

export function widgetDef(type: string): WidgetDef | undefined {
  return WIDGET_BY_TYPE.get(type as WidgetType);
}

/** Older optional add-ons, now shown as Text / Photo widgets under these names. */
export const LEGACY_TEXT_WIDGETS: Record<string, string> = {
  welcome: "Welcome",
  purpose: "Authority",
  vision_values: "Vision & values",
  priorities: "Current priorities",
  success_measures: "Success measures",
  responsibilities: "Key responsibilities",
  deliverables: "Deliverables",
  policies: "Policies",
  role_descriptions: "Role descriptions",
  resources_budget: "Transparency",
  dependencies: "Circle links",
  review_date: "Review date",
};

export const TEXT_WIDGET_NAME_MAX = 80;

export function isTextWidgetKey(key: string): boolean {
  return /^text_[a-z0-9]{4,40}$/.test(key) || Object.prototype.hasOwnProperty.call(LEGACY_TEXT_WIDGETS, key);
}

/** A fresh key for a new Text / Photo widget. */
export function newTextWidgetKey(): string {
  return `text_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Shown in How to join until the circle writes its own. */
export const HOW_TO_JOIN_SAMPLE = "Join one of our open meetings and let us know if you are interested.";

/** About this circle starts with these headings, each with an empty bullet (same as migration 0056). */
export const DEFAULT_ABOUT_HTML =
  "<h3>Welcome!</h3><ul><li><br></li></ul><h3>Purpose</h3><ul><li><br></li></ul>" +
  "<h3>Key responsibilities</h3><ul><li><br></li></ul><h3>Policies</h3><ul><li><br></li></ul>";

/** Circle status as people see it. Stored as 'active' / 'dormant'. */
export const CIRCLE_STATUS_LABELS: Record<string, string> = { active: "Active", dormant: "Inactive" };

/**
 * The italic label after "About this circle" until both boxes are ticked, naming the circles whose
 * approval is still needed; null when nothing is pending. Central Circle has no parent, so only its
 * own approval counts.
 */
export function aboutDraftLabel(input: {
  circleName: string;
  parentName: string | null;
  approvedByCircle: boolean;
  approvedByParent: boolean;
}): string | null {
  const pending: string[] = [];
  if (!input.approvedByCircle) pending.push(input.circleName);
  if (input.parentName && !input.approvedByParent) pending.push(input.parentName);
  if (pending.length === 0) return null;
  return `Draft – pending ${pending.join(" and ")} approval`;
}

/** "2027-06-30" → "Jun 30, 2027". Empty for anything that isn't a date. */
export function formatElementDate(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const d = new Date(`${value}T12:00:00Z`);
  return d.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** True once the review date has arrived (compared by calendar day). */
export function reviewIsDue(value: string | null | undefined, today = new Date().toISOString().slice(0, 10)): boolean {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A Text / Photo widget's text (not yet cleaned). Older Welcome statements kept their text in
 * circles.welcome_note and older Review dates in value_date; those show until the widget is saved.
 */
export function textWidgetHtml(
  key: string,
  row: { body_html: string; value_date: string | null },
  welcomeNote = "",
): string {
  if (row.body_html.trim()) return row.body_html;
  if (key === "welcome" && welcomeNote.trim()) {
    return welcomeNote
      .trim()
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
      .join("");
  }
  if (key === "review_date" && row.value_date) {
    return `<p>Next review: <strong>${formatElementDate(row.value_date)}</strong>${reviewIsDue(row.value_date) ? " · review is due" : ""}</p>`;
  }
  return "";
}

// ---------------------------------------------------------------------------
// Page layout. The widgets column is a list of units in the order the circle chose (dragged on the
// Edit page). Any widget can sit beside the one above (up to 3 in a row).

export type WidgetRow = { position: number | null; beside_previous: number; title?: string };

export type PlacedWidget = {
  /** Row key in circle_elements ("events", "text_…", or an older add-on key like "policies"). */
  key: string;
  type: WidgetType;
  /** Name in the Edit page list and in "On this page" (Text / Photo: the name the circle gave it). */
  label: string;
  beside: boolean;
  defaultRank: number;
};

/**
 * The circle's widgets in page order. `saved` holds the widget rows the circle has (not removed);
 * `removed` the keys it removed. Default widgets show until removed.
 */
export function orderedWidgets(saved: Map<string, WidgetRow>, removed: Set<string> = new Set()): PlacedWidget[] {
  const units: (PlacedWidget & { position: number | null })[] = [];
  for (const w of WIDGETS) {
    if (w.type === "text" || w.comingSoon) continue;
    const row = saved.get(w.type);
    if (!row && !(w.defaultOn && !removed.has(w.type))) continue;
    units.push({
      key: w.type,
      type: w.type,
      label: w.label,
      // Meeting notes sit beside Meetings & events until the circle moves them.
      beside: row ? !!row.beside_previous : w.type === "meeting_notes",
      defaultRank: w.defaultRank,
      position: row?.position ?? null,
    });
  }
  for (const [key, row] of saved) {
    if (!isTextWidgetKey(key)) continue;
    units.push({
      key,
      type: "text",
      label: row.title?.trim() || LEGACY_TEXT_WIDGETS[key] || "Text / Photo",
      beside: !!row.beside_previous,
      // An older Welcome statement stays first until the circle moves it.
      defaultRank: key === "welcome" ? 0 : 20,
      position: row.position,
    });
  }
  const sortKey = (u: { position: number | null; defaultRank: number }) => u.position ?? u.defaultRank;
  return units
    .sort((a, b) => sortKey(a) - sortKey(b) || a.defaultRank - b.defaultRank || a.key.localeCompare(b.key))
    .map(({ position: _p, ...u }, i) => ({ ...u, beside: i > 0 && u.beside }));
}

/** Group widgets into rows: a widget marked "beside" joins the row above (up to 3 a row). */
export function layoutRows<T extends { beside: boolean }>(units: T[]): T[][] {
  const rows: T[][] = [];
  for (const u of units) {
    const last = rows[rows.length - 1];
    if (u.beside && last && last.length < 3) last.push(u);
    else rows.push([u]);
  }
  return rows;
}
