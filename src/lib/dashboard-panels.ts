// Roadmap Phase 10 (10.1, Q10.1–Q10.3): the dashboard's panels and each person's saved layout.
// Pure helpers (no database), so they're easy to test.

export type PanelKey =
  | "assigned"
  | "alliance"
  | "events"
  | "circles"
  | "messages"
  | "forums"
  | "polls"
  | "agenda"
  | "reminders"
  | "meet";

export type PanelSize = "narrow" | "wide";

export type PanelSetting = { key: PanelKey; size: PanelSize; hidden: boolean };

export type PanelInfo = {
  key: PanelKey;
  label: string;
  /** One line shown in the "Add a panel" list while customizing. */
  hint: string;
  defaultSize: PanelSize;
  /** Q10.1: a new steward sees only Assigned items, Alliance updates and Upcoming events. */
  shownByDefault: boolean;
};

/** Every panel, in the default order. */
export const DASHBOARD_PANELS: PanelInfo[] = [
  { key: "assigned", label: "Assigned items", hint: "Approvals, polls, reviews and tasks waiting for you", defaultSize: "wide", shownByDefault: true },
  { key: "alliance", label: "Alliance updates", hint: "News from the Alliance and new members", defaultSize: "narrow", shownByDefault: true },
  { key: "events", label: "Upcoming events", hint: "Your next events, with quick RSVP", defaultSize: "narrow", shownByDefault: true },
  { key: "circles", label: "Circle updates", hint: "New resources and decisions in your circles", defaultSize: "narrow", shownByDefault: false },
  { key: "messages", label: "Messages", hint: "Your latest conversations", defaultSize: "narrow", shownByDefault: false },
  { key: "forums", label: "Forums", hint: "Latest threads in forums you can see", defaultSize: "narrow", shownByDefault: false },
  { key: "polls", label: "Polls waiting for me", hint: "Open polls you haven't answered yet", defaultSize: "narrow", shownByDefault: false },
  { key: "agenda", label: "Agenda items to approve", hint: "Suggested topics in circles where you hold a named role", defaultSize: "narrow", shownByDefault: false },
  { key: "reminders", label: "Reminders", hint: "Event reminders and notices (also in the bell)", defaultSize: "narrow", shownByDefault: false },
  // Roadmap 14.3 (Q14.4): buddy call suggestions.
  { key: "meet", label: "People you might like to meet", hint: "Stewards and pods that share your interests, for a buddy call", defaultSize: "narrow", shownByDefault: false },
];

const PANEL_BY_KEY = new Map(DASHBOARD_PANELS.map((p) => [p.key, p]));

export const isPanelKey = (v: unknown): v is PanelKey => typeof v === "string" && PANEL_BY_KEY.has(v as PanelKey);

export function panelInfo(key: PanelKey): PanelInfo {
  return PANEL_BY_KEY.get(key)!;
}

export function defaultDashboardLayout(): PanelSetting[] {
  return DASHBOARD_PANELS.map((p) => ({ key: p.key, size: p.defaultSize, hidden: !p.shownByDefault }));
}

/**
 * Turn whatever was saved (or sent by the browser) into a complete, valid layout:
 * unknown keys and repeats are dropped, bad sizes fall back to the panel's default, and panels
 * missing from the saved list (for example ones added to the site later) are added at the end,
 * hidden unless they're shown by default.
 */
export function normalizeDashboardLayout(input: unknown): PanelSetting[] {
  let list: unknown = input;
  if (typeof input === "string") {
    try {
      list = JSON.parse(input);
    } catch {
      list = null;
    }
  }
  if (!Array.isArray(list)) return defaultDashboardLayout();
  const seen = new Set<PanelKey>();
  const out: PanelSetting[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (!isPanelKey(r.key) || seen.has(r.key)) continue;
    seen.add(r.key);
    const info = panelInfo(r.key);
    out.push({
      key: r.key,
      size: r.size === "narrow" || r.size === "wide" ? r.size : info.defaultSize,
      hidden: r.hidden === true,
    });
  }
  for (const p of DASHBOARD_PANELS) {
    if (!seen.has(p.key)) out.push({ key: p.key, size: p.defaultSize, hidden: !p.shownByDefault });
  }
  return out;
}

/** Same panels, order, sizes and hidden flags? (Used to skip saving the default layout.) */
export function sameLayout(a: PanelSetting[], b: PanelSetting[]): boolean {
  return a.length === b.length && a.every((p, i) => p.key === b[i].key && p.size === b[i].size && p.hidden === b[i].hidden);
}
