// Agenda and Decision log helpers (Roadmap Phase 8a; Q8.1, Q8.2). No SQL here — see db.ts.

export type AgendaStatus = "suggested" | "open" | "decided" | "declined" | "closed";
export type AgendaSource = "manual" | "notes" | "revisit";

/** Eisenhower matrix quadrants, in priority order. */
export type Quadrant = "do" | "schedule" | "quick" | "later";

export const QUADRANTS: { key: Quadrant; label: string; help: string; important: 0 | 1; urgent: 0 | 1 }[] = [
  { key: "do", label: "Urgent and important", help: "Deal with these first.", important: 1, urgent: 1 },
  { key: "schedule", label: "Important, not urgent", help: "Plan time for these.", important: 1, urgent: 0 },
  { key: "quick", label: "Urgent, less important", help: "Handle quickly or hand on.", important: 0, urgent: 1 },
  { key: "later", label: "Neither urgent nor important", help: "When there’s time.", important: 0, urgent: 0 },
];

export function quadrantOf(item: { important: number; urgent: number }): Quadrant {
  if (item.important && item.urgent) return "do";
  if (item.important) return "schedule";
  if (item.urgent) return "quick";
  return "later";
}

export function quadrantLabel(item: { important: number; urgent: number }): string {
  const q = quadrantOf(item);
  return QUADRANTS.find((x) => x.key === q)!.label;
}

/** Sort Agenda items by priority (Eisenhower), then oldest first. */
export function sortByPriority<T extends { important: number; urgent: number; created_at: string; id: number }>(items: T[]): T[] {
  const rank = (i: T) => QUADRANTS.findIndex((q) => q.key === quadrantOf(i));
  return [...items].sort((a, b) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at) || a.id - b.id);
}

/** Revisit options for a decision (8.2). */
export type Revisit = "na" | "1m" | "3m" | "6m" | "1y" | "3y" | "5y";

export const REVISIT_OPTIONS: { key: Revisit; label: string; months: number }[] = [
  { key: "na", label: "N/A (no revisit)", months: 0 },
  { key: "1m", label: "1 month", months: 1 },
  { key: "3m", label: "3 months", months: 3 },
  { key: "6m", label: "6 months", months: 6 },
  { key: "1y", label: "1 year", months: 12 },
  { key: "3y", label: "3 years", months: 36 },
  { key: "5y", label: "5 years", months: 60 },
];

export function isRevisit(value: string): value is Revisit {
  return REVISIT_OPTIONS.some((o) => o.key === value);
}

export function revisitLabel(value: string): string {
  return REVISIT_OPTIONS.find((o) => o.key === value)?.label ?? "N/A (no revisit)";
}

/**
 * The revisit date (YYYY-MM-DD) for a decision made on `decidedOn` (YYYY-MM-DD or ISO), or null
 * for N/A. Months are calendar months; a day that doesn't exist (e.g. 31st) rolls back to the
 * last day of that month.
 */
export function revisitDate(decidedOn: string, revisit: string): string | null {
  const months = REVISIT_OPTIONS.find((o) => o.key === revisit)?.months ?? 0;
  if (!months) return null;
  const [y, m, d] = decidedOn.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const totalMonth = m - 1 + months;
  const year = y + Math.floor(totalMonth / 12);
  const month = totalMonth % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export const AGENDA_STATUS_LABELS: Record<AgendaStatus, string> = {
  suggested: "Suggested, waiting for approval",
  open: "On the agenda",
  decided: "Decided",
  declined: "Not accepted",
  closed: "Taken off the agenda",
};

/** Jump-link anchors so the Agenda and Decision log point at each other's exact entry (8.3). */
export const agendaAnchor = (id: number) => `agenda-${id}`;
export const decisionAnchor = (id: number) => `decision-${id}`;
export const agendaHref = (slug: string, id?: number) =>
  `/stewards/circles/${slug}/agenda${id ? `#${agendaAnchor(id)}` : ""}`;
export const decisionsHref = (slug: string, id?: number) =>
  `/stewards/circles/${slug}/decisions${id ? `#${decisionAnchor(id)}` : ""}`;

export const AGENDA_TITLE_MAX = 200;
export const AGENDA_DETAILS_MAX = 4000;
