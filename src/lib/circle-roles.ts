// Named circle roles (Roadmap Phase 2). No SQL here: shared by pages, API routes and db.ts.
//
// Decisions (src/docs/ROADMAP.md, Part D):
// - Named roles are Leader, Delegate, Facilitator and Secretary; everyone else is a Member (Q0.2).
// - All four named roles have the same editing powers for their circle, as do site admins (Q0.2).
// - One person may hold several named roles in a circle (Q2.1). A circle may have several Leaders
//   (client, 2026-12-21); Delegate, Facilitator and Secretary have one holder each (Q2.2, Q2.8).
// - Roles are assigned by admins and by the circle's named roles (Q2.3).
// - An ended term is shown and flagged as a reminder; the role stays until someone changes it (Q2.4).
// - Leaders and Delegates of every circle are automatically members of Central Circle (2.5).

export const NAMED_ROLES = ["leader", "delegate", "facilitator", "secretary"] as const;
export type NamedRole = (typeof NAMED_ROLES)[number];

export const NAMED_ROLE_LABELS: Record<NamedRole, string> = {
  leader: "Leader",
  delegate: "Delegate",
  facilitator: "Facilitator",
  secretary: "Secretary",
};

/** Roles that make someone an automatic member of Central Circle. */
export const CENTRAL_CIRCLE_ROLES: readonly NamedRole[] = ["leader", "delegate"];

export const CENTRAL_CIRCLE_SLUG = "central";

/** Roles a circle may give to more than one person at once. */
export const MULTI_HOLDER_ROLES: readonly NamedRole[] = ["leader"];

export function roleAllowsSeveral(role: NamedRole): boolean {
  return MULTI_HOLDER_ROLES.includes(role);
}

export function isNamedRole(value: unknown): value is NamedRole {
  return typeof value === "string" && (NAMED_ROLES as readonly string[]).includes(value);
}

/** Accepts "YYYY-MM-DD" or empty. Returns the date, null for empty, or undefined if invalid. */
export function parseTermDate(value: unknown): string | null | undefined {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const d = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return undefined;
  return raw;
}

/** Today's date as YYYY-MM-DD (UTC). */
export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** True once the term end date has passed (the end date itself still counts as in term). */
export function termHasEnded(termEndsOn: string | null | undefined, today = todayIso()): boolean {
  return !!termEndsOn && termEndsOn < today;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-03-31" → "Mar 31, 2027". */
export function formatTermDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export type CircleRoleHolding = { role: NamedRole; term_ends_on: string | null };

/** Sort roles in the standard order: Leader, Delegate, Facilitator, Secretary. */
export function sortRoles<T extends { role: NamedRole }>(roles: T[]): T[] {
  return [...roles].sort((a, b) => NAMED_ROLES.indexOf(a.role) - NAMED_ROLES.indexOf(b.role));
}
