// Sociocratic elements of a circle (Roadmap Phase 4; decisions Q4.1, Q4.4, Q4.5, Q4.6).
//
// Standard elements are on every circle and can't be removed (🔒). Optional add-ons are other
// sociocratic elements that define a circle (from Sociocracy for All and the Sociocracy 3.0
// domain description / Delegation Canvas), plus Welcome statement, Forum and Polls.
// A circle's chosen add-ons and their text live in the `circle_elements` table (migration 0029).

export type ElementKind =
  /** Rich text written by the circle (cleaned with cleanRichText). */
  | "text"
  /** A single date (Review date). */
  | "date"
  /** The circle's welcome statement (stored in circles.welcome_note, plain text). */
  | "welcome"
  /** The circle's forums and outside chat links (Roadmap 9.1, 9.6). */
  | "forum"
  /** Built in a later phase: shows a "Coming soon" note until then (Q4.4). */
  | "soon";

export type CircleElement = {
  key: string;
  label: string;
  /** The question shown under the heading, like Aims' "What do we want to accomplish?". */
  help: string;
  kind: ElementKind;
  /** Which roadmap phase builds it, for "Coming soon" elements. */
  comingIn?: string;
};

/** On every circle; can't be removed. (Purpose/Aim and Domain live in the "Purpose/Aim & Domain" cluster.) */
export const STANDARD_ELEMENTS: CircleElement[] = [
  { key: "aims", label: "Purpose/Aim", help: "What do we want to accomplish?", kind: "text" },
  { key: "domain", label: "Domain", help: "What are the areas of activity?", kind: "text" },
  { key: "members", label: "Members & roles", help: "Who is in the circle and who holds which role.", kind: "text" },
  { key: "events", label: "Meetings & events", help: "When and where the circle meets.", kind: "text" },
  { key: "meeting_notes", label: "Meeting notes", help: "Notes from each meeting, made from a template.", kind: "soon", comingIn: "Phase 7" },
  { key: "agenda", label: "Agenda", help: "Topics waiting for the circle, by importance and urgency.", kind: "soon", comingIn: "Phase 8" },
  { key: "decisions", label: "Decision log", help: "Decisions the circle has made by consent.", kind: "text" },
  { key: "resources", label: "Resources", help: "Documents, links and files the circle shares.", kind: "text" },
  { key: "how_to_join", label: "How to join", help: "What a steward does to get involved.", kind: "text" },
  { key: "tor", label: "Terms of Reference", help: "The circle's Terms of Reference.", kind: "text" },
  { key: "parent", label: "Parent circle", help: "Which circle this one is part of.", kind: "text" },
];

/** Optional add-ons. Order = order on the circle page and in the side menu. */
export const OPTIONAL_ELEMENTS: CircleElement[] = [
  { key: "welcome", label: "Welcome statement", help: "A warm welcome or current news for visitors to this page.", kind: "welcome" },
  // "Authority" replaced Purpose / Driver and Constraints (2026-12-19); it keeps the old "purpose"
  // key so circles keep their text, and Constraints text was moved in (migration 0039).
  { key: "purpose", label: "Authority", help: "What can this circle decide on its own, and where are the limits?", kind: "text" },
  { key: "vision_values", label: "Vision & values", help: "What future are we working toward, and what values guide how we work?", kind: "text" },
  { key: "priorities", label: "Current priorities", help: "What are we focusing on right now?", kind: "text" },
  { key: "success_measures", label: "Success measures", help: "How will we know we're doing well?", kind: "text" },
  { key: "responsibilities", label: "Key responsibilities", help: "What do we have responsibility for?", kind: "text" },
  { key: "deliverables", label: "Deliverables", help: "What do we produce, and who is it for?", kind: "text" },
  { key: "policies", label: "Policies", help: "What standing agreements has this circle consented to?", kind: "text" },
  { key: "role_descriptions", label: "Role descriptions", help: "What does each role in this circle do?", kind: "text" },
  { key: "resources_budget", label: "Transparency", help: "What resources do we have access to, and how are we accountable for our outputs?", kind: "text" },
  { key: "dependencies", label: "Circle links", help: "Which circles or partners do we rely on or work closely with?", kind: "text" },
  { key: "review_date", label: "Review date", help: "When will we next review this circle's definition?", kind: "date" },
  { key: "forum", label: "Forum", help: "Discussion boards and outside group chats for the circle.", kind: "forum" },
  { key: "polls", label: "Polls", help: "Gather feedback before a meeting.", kind: "soon", comingIn: "Phase 8" },
];

const OPTIONAL_BY_KEY = new Map(OPTIONAL_ELEMENTS.map((e) => [e.key, e]));

export function optionalElement(key: string): CircleElement | undefined {
  return OPTIONAL_BY_KEY.get(key);
}

export function isOptionalElementKey(key: string): boolean {
  return OPTIONAL_BY_KEY.has(key);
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

// ---------------------------------------------------------------------------
// Page layout (decision Q4.7). The main column of a circle page is a list of "units" in an order
// the circle chooses. Standard units are fixed clusters shown side by side; optional add-ons are
// single units that can sit beside the unit above. Parent circle (under the name), Members &
// roles (side column) and How to join (button for visitors) always stay in their place.

export type LayoutUnit = {
  key: string;
  /** Name in the menu and in "On this page". */
  label: string;
  /** Standard: can't be removed. */
  locked: boolean;
  /** Add-ons can sit beside the unit above; standard clusters always get their own row. */
  canSitBeside: boolean;
  /** Where it goes before the circle has chosen an order. */
  defaultRank: number;
};

export const STANDARD_UNITS: LayoutUnit[] = [
  { key: "aims_domain", label: "Purpose/Aim & Domain", locked: true, canSitBeside: false, defaultRank: 10 },
  { key: "meetings", label: "Meetings & events · Meeting notes", locked: true, canSitBeside: false, defaultRank: 50 },
  { key: "agenda_decisions", label: "Agenda · Decision log", locked: true, canSitBeside: false, defaultRank: 60 },
  { key: "resources", label: "Resources", locked: true, canSitBeside: false, defaultRank: 70 },
];

/** Always in the same place, so not in the order list. */
export const FIXED_ELEMENTS = [
  { key: "created", label: "Created date", where: "just above Parent circle" },
  { key: "parent", label: "Parent circle", where: "just under the circle name" },
  { key: "members", label: "Members & roles", where: "in the side column" },
  { key: "how_to_join", label: "How to join", where: "a button for stewards who aren't members" },
] as const;

const OPTIONAL_RANK: Record<string, number> = { welcome: 0, forum: 80, polls: 81 };

function optionalUnit(e: CircleElement, index: number): LayoutUnit {
  return {
    key: e.key,
    label: e.label,
    locked: false,
    canSitBeside: true,
    defaultRank: OPTIONAL_RANK[e.key] ?? 20 + index,
  };
}

const STANDARD_UNIT_KEYS = new Set(STANDARD_UNITS.map((u) => u.key));

export function isStandardUnitKey(key: string): boolean {
  return STANDARD_UNIT_KEYS.has(key);
}

export type PlacedUnit = LayoutUnit & { beside: boolean };

/**
 * The circle's units in page order: every standard cluster plus the add-ons it has added.
 * `saved` holds positions chosen on the Edit page (none yet = default order).
 */
export function orderedUnits(
  saved: Map<string, { position: number | null; beside_previous: number }>,
): PlacedUnit[] {
  const units: LayoutUnit[] = [
    ...STANDARD_UNITS,
    ...OPTIONAL_ELEMENTS.map(optionalUnit).filter((u) => saved.has(u.key)),
  ];
  const sortKey = (u: LayoutUnit) => saved.get(u.key)?.position ?? u.defaultRank;
  return units
    .map((u) => ({ ...u, beside: u.canSitBeside && !!saved.get(u.key)?.beside_previous }))
    .sort((a, b) => sortKey(a) - sortKey(b) || a.defaultRank - b.defaultRank);
}

/** Group units into rows: a unit marked "beside" joins the row above (up to 3 add-ons a row). */
export function layoutRows(units: PlacedUnit[]): PlacedUnit[][] {
  const rows: PlacedUnit[][] = [];
  for (const u of units) {
    const last = rows[rows.length - 1];
    if (u.beside && last && last.length < 3 && last.every((x) => x.canSitBeside)) last.push(u);
    else rows.push([u]);
  }
  return rows;
}
