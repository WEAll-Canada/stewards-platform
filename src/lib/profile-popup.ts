// Data for the reusable profile pop-up (Roadmap 3.1). No SQL here.
import { NAMED_ROLE_LABELS, type NamedRole, sortRoles } from "./circle-roles";
import type { ProfileCard } from "./db";

/** What a trigger element carries in its data-profile attribute (JSON). */
export type ProfilePopupData = {
  id: number;
  name: string;
  role: string;
  regions: string;
  interests: string[];
  about: string;
  canMessage: boolean;
};

/** "A|b, c" → ["A", "b", "c"] (interests and regions are stored pipe- or comma-separated). */
export function splitList(raw: string): string[] {
  return raw
    .split(/[|,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "Leader & Secretary", "Member", or "via Food Circle · Delegate" for Central Circle. */
export function roleText(
  roles: NamedRole[],
  via: { circle_name: string; role: NamedRole }[] = [],
): string {
  const parts: string[] = [];
  if (roles.length) parts.push(roles.map((r) => NAMED_ROLE_LABELS[r]).join(" & "));
  // One entry per circle: "via Policy · Leader & Delegate".
  const byCircle = new Map<string, NamedRole[]>();
  for (const v of via) byCircle.set(v.circle_name, [...(byCircle.get(v.circle_name) ?? []), v.role]);
  for (const [circle, rs] of byCircle) {
    const labels = sortRoles(rs.map((role) => ({ role }))).map((r) => NAMED_ROLE_LABELS[r.role]);
    parts.push(`via ${circle} · ${labels.join(" & ")}`);
  }
  return parts.join("; ") || "Member";
}

export function profilePopupData(card: ProfileCard, role: string, viewerId: number): ProfilePopupData {
  return {
    id: card.user_id,
    name: card.display_name,
    role,
    regions: splitList(card.regions).join(", "),
    interests: splitList(card.interests),
    about: card.about.trim(),
    canMessage: card.can_message && card.user_id !== viewerId,
  };
}

/**
 * JSON for a data-profile attribute. "<" and ">" are written as \u003c / \u003e so a name
 * like "</script>" never appears as raw markup anywhere in the page.
 */
export function profilePopupJson(data: ProfilePopupData): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");
}

/**
 * Roles across every circle, for pop-ups outside a circle (Roadmap 9.4):
 * "Policy · Leader & Delegate; Food · Secretary", or "Steward" when the person holds no named role.
 */
export function rolesAcrossCircles(list: { circle_name: string; role: NamedRole }[]): string {
  const byCircle = new Map<string, NamedRole[]>();
  for (const r of list) byCircle.set(r.circle_name, [...(byCircle.get(r.circle_name) ?? []), r.role]);
  const parts = [...byCircle].map(([circle, rs]) => {
    const labels = sortRoles(rs.map((role) => ({ role }))).map((r) => NAMED_ROLE_LABELS[r.role]);
    return `${circle} · ${labels.join(" & ")}`;
  });
  return parts.join("; ") || "Steward";
}
