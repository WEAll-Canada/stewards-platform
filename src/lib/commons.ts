// Commons helpers that don't touch the database (no SQL here — see db.ts).

/** Built-in resources every circle gets. They can be renamed, never deleted. */
export const CORE_RESOURCES = [
  {
    key: "tor_decisions",
    title: "ToR & Decision Log",
    summary: "Terms of reference for this circle, and a running log of decisions.",
  },
  {
    key: "glossary_contacts",
    title: "Glossary & Contacts",
    summary: "Shared terms, and the people and organizations this circle works with.",
  },
  {
    key: "meeting_notes",
    title: "Meeting Notes",
    summary: "Notes from circle meetings, newest first.",
  },
  {
    key: "outputs_archive",
    title: "Outputs Archive",
    summary: "Finished work this circle has produced.",
  },
] as const;

export type CoreKey = (typeof CORE_RESOURCES)[number]["key"];

/** Split a "a, b | c" tag string into clean, de-duplicated tags (lower-case for matching). */
export function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,|]/)) {
    const tag = part.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.slice(0, 12);
}

/** Short plain-text preview for a card. */
export function previewText(summary: string, body: string, max = 180): string {
  const text = (summary || body).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(url);
}

export type MeetingSuggestion =
  | { type: "update"; target: CoreKey; title: string; body: string }
  | { type: "new"; title: string; body: string; url: string };

const LINE_RULES: { pattern: RegExp; target: CoreKey; label: string }[] = [
  { pattern: /^(decision|decided)\s*[:\-–—]\s*(.+)$/i, target: "tor_decisions", label: "Decision" },
  { pattern: /^(term|definition|glossary)\s*[:\-–—]\s*(.+)$/i, target: "glossary_contacts", label: "Term" },
  { pattern: /^(contact)\s*[:\-–—]\s*(.+)$/i, target: "glossary_contacts", label: "Contact" },
  { pattern: /^(output|deliverable)\s*[:\-–—]\s*(.+)$/i, target: "outputs_archive", label: "Output" },
];

const NEW_RESOURCE = /^(resource|reading|read|link)\s*[:\-–—]\s*(.+)$/i;
const URL_IN_TEXT = /(https?:\/\/[^\s)]+)/i;

/**
 * Look through meeting notes for tagged lines and turn them into suggestions.
 * Recognised line starts: "Decision:", "Term:", "Contact:", "Output:", "Resource:".
 * Bullets ("- ", "* ", "• ") before the label are ignored.
 */
export function scanMeetingNotes(notes: string): MeetingSuggestion[] {
  const out: MeetingSuggestion[] = [];
  const seen = new Set<string>();
  for (const rawLine of notes.split(/\r?\n/)) {
    const line = rawLine.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
    if (!line) continue;

    const rule = LINE_RULES.find((r) => r.pattern.test(line));
    if (rule) {
      const text = line.match(rule.pattern)![2].trim();
      const key = `${rule.target}:${text.toLowerCase()}`;
      if (!text || seen.has(key)) continue;
      seen.add(key);
      out.push({ type: "update", target: rule.target, title: `${rule.label}: ${text}`.slice(0, 200), body: `${rule.label}: ${text}` });
      continue;
    }

    const resource = line.match(NEW_RESOURCE);
    if (resource) {
      const text = resource[2].trim();
      const url = text.match(URL_IN_TEXT)?.[1] ?? "";
      const title = (text.replace(URL_IN_TEXT, "").replace(/[\s\-–—:]+$/, "").trim() || url).slice(0, 200);
      const key = `new:${(url || title).toLowerCase()}`;
      if (!title || seen.has(key)) continue;
      seen.add(key);
      out.push({ type: "new", title, body: text, url });
    }
  }
  return out;
}

// ---------- Uploaded files ----------

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

/** Allowed file types, decided by extension (never by what the browser claims). */
export const UPLOAD_TYPES: Record<string, { type: string; label: string; inline?: boolean; text?: boolean }> = {
  pdf: { type: "application/pdf", label: "PDF", inline: true },
  doc: { type: "application/msword", label: "Word" },
  docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word" },
  odt: { type: "application/vnd.oasis.opendocument.text", label: "OpenDocument" },
  xls: { type: "application/vnd.ms-excel", label: "Excel" },
  xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", label: "Excel" },
  ods: { type: "application/vnd.oasis.opendocument.spreadsheet", label: "OpenDocument" },
  ppt: { type: "application/vnd.ms-powerpoint", label: "PowerPoint" },
  pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", label: "PowerPoint" },
  odp: { type: "application/vnd.oasis.opendocument.presentation", label: "OpenDocument" },
  txt: { type: "text/plain; charset=utf-8", label: "Text", inline: true, text: true },
  md: { type: "text/plain; charset=utf-8", label: "Text", inline: true, text: true },
  csv: { type: "text/csv; charset=utf-8", label: "CSV", text: true },
  png: { type: "image/png", label: "Image", inline: true },
  jpg: { type: "image/jpeg", label: "Image", inline: true },
  jpeg: { type: "image/jpeg", label: "Image", inline: true },
  gif: { type: "image/gif", label: "Image", inline: true },
  webp: { type: "image/webp", label: "Image", inline: true },
};

export const UPLOAD_ACCEPT = Object.keys(UPLOAD_TYPES).map((ext) => `.${ext}`).join(",");

export function fileExtension(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

export function uploadTypeFor(name: string) {
  return UPLOAD_TYPES[fileExtension(name)] ?? null;
}

/** A safe file name for storage and download headers. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  return base.replace(/[^\w.\- ()]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "file";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

/** CSS colour variable for a circle's colour token. */
export function circleAccentVar(token: string): string {
  const map: Record<string, string> = {
    central: "var(--circle-central)",
    knowledge: "var(--circle-knowledge)",
    policy: "var(--circle-policy)",
    liberating: "var(--circle-liberating)",
    grassroots: "var(--circle-grassroots)",
  };
  return map[token] ?? "var(--color-ink)";
}
