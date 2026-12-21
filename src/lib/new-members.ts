// Dashboard "new members" cards (client request, 2026-12-21). Pure helpers, easy to test.

export const DAY_MS = 24 * 60 * 60 * 1000;
/** How far back the dashboard looks for new members. */
export const NEW_MEMBER_DAYS = 14;
/** How many days each "N new members joined" card covers. */
export const NEW_MEMBER_WINDOW_DAYS = 2;

/**
 * Split new members (newest first) into 2-day windows counted back from now: one group per
 * window that has anyone in it, newest window first.
 */
export function groupNewMembers<T extends { created_at: string }>(members: T[], nowMs: number): T[][] {
  const windowMs = NEW_MEMBER_WINDOW_DAYS * DAY_MS;
  const groups = new Map<number, T[]>();
  for (const m of members) {
    const at = Date.parse(m.created_at);
    if (!Number.isFinite(at)) continue;
    const idx = Math.max(0, Math.floor((nowMs - at) / windowMs));
    if (!groups.has(idx)) groups.set(idx, []);
    groups.get(idx)!.push(m);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
}
