// Roadmap Phase 10 (10.1, Q10.1–Q10.3): the dashboard's panels and each person's saved layout.
// Pure helpers (no database), so they're easy to test.

export type PanelKey =
  | "assigned"
  | "updates"
  | "events"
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
  /** Q10.1: a new steward sees only Assigned items, Updates and Upcoming events. */
  shownByDefault: boolean;
};

/** Every panel, in the default order. */
export const DASHBOARD_PANELS: PanelInfo[] = [
  { key: "assigned", label: "Assigned items", hint: "Approvals, polls, reviews and tasks waiting for you", defaultSize: "wide", shownByDefault: true },
  // 2026-12-21: "Alliance updates" and "Circle updates" became one Updates feed, newest first.
  { key: "updates", label: "Updates", hint: "Alliance news, new members, forum posts and what's new in your circles", defaultSize: "narrow", shownByDefault: true },
  { key: "events", label: "Upcoming events", hint: "Your next events, with quick RSVP", defaultSize: "narrow", shownByDefault: true },
  { key: "messages", label: "Messages", hint: "Your latest conversations", defaultSize: "narrow", shownByDefault: false },
  { key: "forums", label: "Forums", hint: "Latest threads in forums you can see", defaultSize: "narrow", shownByDefault: false },
  { key: "polls", label: "Polls waiting for me", hint: "Open polls you haven't answered yet", defaultSize: "narrow", shownByDefault: false },
  { key: "agenda", label: "Agenda items to approve", hint: "Suggested topics in circles where you hold a named role", defaultSize: "narrow", shownByDefault: false },
  { key: "reminders", label: "Reminders", hint: "Event reminders and notices (also in the bell)", defaultSize: "narrow", shownByDefault: false },
  // Roadmap 14.3 (Q14.4): buddy call suggestions.
  { key: "meet", label: "People you might like to meet", hint: "Stewards who share your interests, for a buddy call", defaultSize: "narrow", shownByDefault: false },
];

const PANEL_BY_KEY = new Map(DASHBOARD_PANELS.map((p) => [p.key, p]));

export const isPanelKey = (v: unknown): v is PanelKey => typeof v === "string" && PANEL_BY_KEY.has(v as PanelKey);

/** Panels that were merged into another one: old saved layouts switch over automatically. */
const MERGED_PANELS: Record<string, PanelKey> = { alliance: "updates", circles: "updates" };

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
    const merged = typeof r.key === "string" ? MERGED_PANELS[r.key] : undefined;
    const key = merged ?? r.key;
    if (!isPanelKey(key)) continue;
    const hidden = r.hidden === true;
    if (seen.has(key)) {
      // A merged panel shows if any of the panels it replaced was showing.
      const earlier = out.find((p) => p.key === key);
      if (merged && earlier && earlier.hidden && !hidden) earlier.hidden = false;
      continue;
    }
    seen.add(key);
    const info = panelInfo(key);
    out.push({
      key,
      size: r.size === "narrow" || r.size === "wide" ? r.size : info.defaultSize,
      hidden,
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
