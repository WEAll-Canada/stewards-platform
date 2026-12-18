/** Steward audience segments for campaigns (Festival segment idea, D1-friendly). */

export type FilterKind = "circle" | "role" | "interest";

/** One optional narrowing rule: circle id, role name, or interest label. */
export type SegmentFilter = { kind: FilterKind; value: string };

/**
 * A campaign audience: everyone eligible for newsletters (active, email updates on),
 * narrowed by any filters. Filters combine as AND (a person must match all of them).
 */
export type CampaignSegment = { filters: SegmentFilter[] };

const FILTER_KINDS: readonly FilterKind[] = ["circle", "role", "interest"];

function cleanFilters(list: unknown): SegmentFilter[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: SegmentFilter[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const kind = String((item as Record<string, unknown>).kind ?? "") as FilterKind;
    const value = String((item as Record<string, unknown>).value ?? "").trim();
    if (!FILTER_KINDS.includes(kind) || !value) continue;
    const key = `${kind}:${value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, value });
  }
  return out.slice(0, 20);
}

/**
 * Reads an audience from a saved string or a request body.
 * Saved forms: "all_opted_in", the older single-filter "circle:3" / "role:admin" /
 * "interest:Food", and "filters:[...]" (JSON) for several filters.
 */
export function parseSegment(raw: unknown): CampaignSegment {
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.filters)) return { filters: cleanFilters(obj.filters) };
    return { filters: cleanFilters([{ kind: obj.kind, value: obj.value }]) };
  }
  const text = String(raw ?? "all_opted_in").trim();
  if (text.startsWith("filters:")) {
    try {
      return { filters: cleanFilters(JSON.parse(text.slice(8))) };
    } catch {
      return { filters: [] };
    }
  }
  for (const kind of FILTER_KINDS) {
    if (text.startsWith(`${kind}:`)) return { filters: cleanFilters([{ kind, value: text.slice(kind.length + 1) }]) };
  }
  return { filters: [] };
}

export function serializeSegment(segment: CampaignSegment): string {
  const filters = cleanFilters(segment.filters);
  if (filters.length === 0) return "all_opted_in";
  if (filters.length === 1) return `${filters[0].kind}:${filters[0].value}`;
  return `filters:${JSON.stringify(filters)}`;
}

const ROLE_LABELS: Record<string, string> = {
  admin: "Platform admins",
  circle_lead: "Circle leads",
  steward: "Stewards",
};

/** Plain-words summary, e.g. "Everyone eligible · in Food Circle · interest: Housing". */
export function describeSegment(raw: unknown, circleNames: Map<string, string> = new Map()): string {
  const { filters } = parseSegment(raw);
  const parts = ["Everyone eligible"];
  for (const f of filters) {
    if (f.kind === "circle") parts.push(`in ${circleNames.get(f.value) ?? `circle #${f.value}`}`);
    if (f.kind === "role") parts.push(`role: ${ROLE_LABELS[f.value] ?? f.value}`);
    if (f.kind === "interest") parts.push(`interest: ${f.value}`);
  }
  return parts.join(" · ");
}

export const MERGE_VARS = [
  { key: "{{display_name}}", label: "Display name" },
  { key: "{{email}}", label: "Email" },
  { key: "{{dashboard_url}}", label: "Dashboard link" },
] as const;

export const HEADER_VARIANTS = [
  { value: "weall_banner", label: "WeAll banner" },
  { value: "plain", label: "Plain (no banner)" },
  { value: "circle_accent", label: "Circle accent" },
] as const;

export function applyMergeVars(
  template: string,
  vars: { display_name: string; email: string; dashboard_url?: string },
): string {
  return template
    .replaceAll("{{display_name}}", vars.display_name || "steward")
    .replaceAll("{{first_name}}", (vars.display_name || "steward").split(" ")[0] || "steward")
    .replaceAll("{{email}}", vars.email)
    .replaceAll("{{dashboard_url}}", vars.dashboard_url || "https://weallcanada.org/stewards/dashboard");
}

export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export function wrapEmailHtml(bodyHtml: string, headerVariant: string): string {
  const banner =
    headerVariant === "plain"
      ? ""
      : `<div style="padding:16px 20px;background:${headerVariant === "circle_accent" ? "#00a9e0" : "#000"};color:#fff;font-family:Lato,Arial,sans-serif;font-weight:700;">WeAll Canada</div>`;
  return `<!doctype html><html><body style="margin:0;font-family:Lato,Arial,sans-serif;color:#111;">${banner}<div style="padding:20px;line-height:1.5;">${bodyHtml}</div></body></html>`;
}
