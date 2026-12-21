// Commons helpers that don't touch the database (no SQL here — see db.ts).

/**
 * Built-in (standard) resources every circle gets. They can be renamed, never deleted.
 * Meeting Notes is a folder (Roadmap 6.3, Q6.4): notes for each meeting go inside it, and it also
 * shows the circle's meeting notes templates. Agenda and Decision Log are filled in by Phase 8.
 */
export const CORE_RESOURCES = [
  {
    key: "tor_decisions",
    title: "ToR",
    summary: "Terms of reference for this circle.",
    folder: false,
  },
  {
    key: "agenda",
    title: "Agenda",
    summary: "Topics waiting for the next meetings.",
    folder: false,
  },
  {
    key: "decision_log",
    title: "Decision Log",
    summary: "Decisions this circle has made, newest first.",
    folder: false,
  },
  {
    key: "meeting_notes",
    title: "Meeting Notes",
    summary: "Notes from each meeting, and the templates they start from.",
    folder: true,
  },
  {
    key: "glossary_contacts",
    title: "Glossary & Contacts",
    summary: "Shared terms, and the people and organizations this circle works with.",
    folder: false,
  },
  {
    key: "outputs_archive",
    title: "Outputs Archive",
    summary: "Finished work this circle has produced.",
    folder: false,
  },
] as const;

export type CoreKey = (typeof CORE_RESOURCES)[number]["key"];

/**
 * Split a "a, b | c" tag string into clean, de-duplicated tags (lower-case for matching).
 * Topic tags have no limit on how many (Q6.5); each tag is kept short.
 */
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
  return out;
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
  { pattern: /^(decision|decided)\s*[:\-–—]\s*(.+)$/i, target: "decision_log", label: "Decision" },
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

/**
 * Known file types, decided by extension (never by what the browser claims). Any other document
 * or media file can be uploaded too (Q6.5) and is offered as a download; only programs and web
 * pages are refused (BLOCKED_UPLOADS), because they could run code.
 * inline = opens in the browser; text = its words are kept so search can find them.
 */
export const UPLOAD_TYPES: Record<string, { type: string; label: string; inline?: boolean; text?: boolean }> = {
  pdf: { type: "application/pdf", label: "PDF", inline: true },
  doc: { type: "application/msword", label: "Word" },
  docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word" },
  odt: { type: "application/vnd.oasis.opendocument.text", label: "OpenDocument" },
  rtf: { type: "application/rtf", label: "Rich text" },
  pages: { type: "application/octet-stream", label: "Pages" },
  xls: { type: "application/vnd.ms-excel", label: "Excel" },
  xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", label: "Excel" },
  ods: { type: "application/vnd.oasis.opendocument.spreadsheet", label: "OpenDocument" },
  numbers: { type: "application/octet-stream", label: "Numbers" },
  ppt: { type: "application/vnd.ms-powerpoint", label: "PowerPoint" },
  pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", label: "PowerPoint" },
  odp: { type: "application/vnd.oasis.opendocument.presentation", label: "OpenDocument" },
  key: { type: "application/octet-stream", label: "Keynote" },
  txt: { type: "text/plain; charset=utf-8", label: "Text", inline: true, text: true },
  md: { type: "text/plain; charset=utf-8", label: "Text", inline: true, text: true },
  csv: { type: "text/csv; charset=utf-8", label: "CSV", text: true },
  json: { type: "application/json", label: "Data" },
  epub: { type: "application/epub+zip", label: "E-book" },
  mobi: { type: "application/octet-stream", label: "E-book" },
  vcf: { type: "text/vcard", label: "Contact card" },
  ics: { type: "text/calendar", label: "Calendar" },
  zip: { type: "application/zip", label: "Zip archive" },
  png: { type: "image/png", label: "Image", inline: true },
  jpg: { type: "image/jpeg", label: "Image", inline: true },
  jpeg: { type: "image/jpeg", label: "Image", inline: true },
  gif: { type: "image/gif", label: "Image", inline: true },
  webp: { type: "image/webp", label: "Image", inline: true },
  heic: { type: "image/heic", label: "Image" },
  tif: { type: "image/tiff", label: "Image" },
  tiff: { type: "image/tiff", label: "Image" },
  svg: { type: "image/svg+xml", label: "Image" },
  mp3: { type: "audio/mpeg", label: "Audio", inline: true },
  m4a: { type: "audio/mp4", label: "Audio", inline: true },
  aac: { type: "audio/aac", label: "Audio", inline: true },
  wav: { type: "audio/wav", label: "Audio", inline: true },
  ogg: { type: "audio/ogg", label: "Audio", inline: true },
  flac: { type: "audio/flac", label: "Audio" },
  mp4: { type: "video/mp4", label: "Video", inline: true },
  m4v: { type: "video/mp4", label: "Video", inline: true },
  webm: { type: "video/webm", label: "Video", inline: true },
  mov: { type: "video/quicktime", label: "Video" },
};

/** Programs, scripts and web pages: never stored, because opening them could run code. */
export const BLOCKED_UPLOADS = new Set([
  "html", "htm", "xhtml", "shtml", "js", "mjs", "cjs", "php", "asp", "aspx", "jsp",
  "exe", "msi", "bat", "cmd", "com", "scr", "pif", "cpl", "dll", "sys", "vbs", "vbe", "wsf", "ps1",
  "sh", "bash", "zsh", "command", "app", "dmg", "pkg", "deb", "rpm", "apk", "ipa", "jar", "msix", "lnk", "reg",
]);

/** Any file the picker should offer (everything; the server refuses blocked types). */
export const UPLOAD_ACCEPT = "";

export function fileExtension(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

export function isBlockedUpload(name: string): boolean {
  return BLOCKED_UPLOADS.has(fileExtension(name));
}

/** How a stored file is served: its known type, or a plain download for anything else. */
export function uploadTypeFor(name: string): { type: string; label: string; inline?: boolean; text?: boolean } | null {
  if (isBlockedUpload(name)) return null;
  const known = UPLOAD_TYPES[fileExtension(name)];
  if (known) return known;
  const ext = fileExtension(name);
  return { type: "application/octet-stream", label: ext ? `${ext.toUpperCase()} file` : "File" };
}

// ---------- Resource type, read automatically (Q6.5) ----------

export type ResourceTypeKey =
  | "folder" | "notes" | "document" | "pdf" | "word" | "sheet" | "slides" | "text" | "image" | "video"
  | "audio" | "podcast" | "book" | "contact" | "archive" | "gdoc" | "gsheet" | "gslides" | "gdrive"
  | "link" | "file";

export type ResourceIconName =
  | "folder" | "notes" | "doc" | "pdf" | "sheet" | "slides" | "image" | "video" | "audio" | "book"
  | "contact" | "archive" | "external" | "file";

export type ResourceType = { key: ResourceTypeKey; label: string; icon: ResourceIconName };

const TYPES: Record<ResourceTypeKey, ResourceType> = {
  folder: { key: "folder", label: "Folder", icon: "folder" },
  notes: { key: "notes", label: "Meeting notes", icon: "notes" },
  document: { key: "document", label: "Document", icon: "doc" },
  pdf: { key: "pdf", label: "PDF", icon: "pdf" },
  word: { key: "word", label: "Word document", icon: "doc" },
  sheet: { key: "sheet", label: "Spreadsheet", icon: "sheet" },
  slides: { key: "slides", label: "Presentation", icon: "slides" },
  text: { key: "text", label: "Text file", icon: "doc" },
  image: { key: "image", label: "Image", icon: "image" },
  video: { key: "video", label: "Video", icon: "video" },
  audio: { key: "audio", label: "Audio", icon: "audio" },
  podcast: { key: "podcast", label: "Podcast", icon: "audio" },
  book: { key: "book", label: "Book", icon: "book" },
  contact: { key: "contact", label: "Contact card", icon: "contact" },
  archive: { key: "archive", label: "Archive", icon: "archive" },
  gdoc: { key: "gdoc", label: "Google Doc", icon: "doc" },
  gsheet: { key: "gsheet", label: "Google Sheet", icon: "sheet" },
  gslides: { key: "gslides", label: "Google Slides", icon: "slides" },
  gdrive: { key: "gdrive", label: "Google Drive file", icon: "file" },
  link: { key: "link", label: "Link", icon: "external" },
  file: { key: "file", label: "File", icon: "file" },
};

const EXT_TYPES: Record<string, ResourceTypeKey> = {
  pdf: "pdf", doc: "word", docx: "word", odt: "word", rtf: "word", pages: "word",
  xls: "sheet", xlsx: "sheet", ods: "sheet", numbers: "sheet", csv: "sheet",
  ppt: "slides", pptx: "slides", odp: "slides", key: "slides",
  txt: "text", md: "text", json: "text",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", heic: "image", tif: "image", tiff: "image", svg: "image",
  mp3: "audio", m4a: "audio", aac: "audio", wav: "audio", ogg: "audio", flac: "audio",
  mp4: "video", m4v: "video", webm: "video", mov: "video", mkv: "video", avi: "video",
  epub: "book", mobi: "book", vcf: "contact", zip: "archive", "7z": "archive", rar: "archive", gz: "archive",
};

/** Read a link's type from where it points (no need for the person to choose). */
function linkType(url: string): ResourceTypeKey {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "link";
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const path = u.pathname.toLowerCase();
  if (host === "docs.google.com") {
    if (path.startsWith("/document")) return "gdoc";
    if (path.startsWith("/spreadsheets")) return "gsheet";
    if (path.startsWith("/presentation")) return "gslides";
    if (path.startsWith("/forms")) return "gdrive";
    return "gdrive";
  }
  if (host === "drive.google.com") return "gdrive";
  if (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com|ted\.com|loom\.com)$/.test(host)) return "video";
  if (
    /(^|\.)(podcasts\.apple\.com|podcasts\.google\.com|anchor\.fm|podbean\.com|buzzsprout\.com|transistor\.fm|simplecast\.com|pca\.st|overcast\.fm|castbox\.fm)$/.test(host) ||
    (host === "open.spotify.com" && /^\/(episode|show)\//.test(path))
  ) return "podcast";
  if (host === "open.spotify.com" || host === "soundcloud.com" || host.endsWith(".bandcamp.com")) return "audio";
  if (
    /(^|\.)(goodreads\.com|openlibrary\.org|bookshop\.org|indigo\.ca|worldcat\.org)$/.test(host) ||
    (host === "books.google.com") ||
    /\/(dp|gp\/product)\/[0-9x]{10}/i.test(path)
  ) return "book";
  const ext = fileExtension(path);
  if (ext && EXT_TYPES[ext]) return EXT_TYPES[ext];
  return "link";
}

/** The type and icon for a Commons item, read from what it is: folder, file, link or page. */
export function resourceType(r: {
  is_folder?: number | boolean | null;
  kind: string;
  url?: string | null;
  file_name?: string | null;
  in_meeting_notes?: boolean;
}): ResourceType {
  if (r.is_folder) return TYPES.folder;
  if (r.file_name) return TYPES[EXT_TYPES[fileExtension(r.file_name)] ?? "file"];
  if (r.kind === "link" && r.url) return TYPES[linkType(r.url)];
  if (r.in_meeting_notes) return TYPES.notes;
  return TYPES.document;
}

// ---------- Privacy (Roadmap 6.2, Q6.3) ----------

export const VISIBILITIES = [
  { value: "circle", label: "Circle members only", help: "Only this circle’s members (and site admins) can see it." },
  { value: "stewards", label: "All stewards", help: "Every steward can see it. It also shows in Central Circle’s tab, tagged with this circle." },
  { value: "public", label: "Public", help: "Anyone with the link can read it, without signing in. For finished outputs." },
] as const;

export type Visibility = (typeof VISIBILITIES)[number]["value"];

export function parseVisibility(v: unknown): Visibility {
  return v === "stewards" || v === "public" ? v : "circle";
}

export function visibilityLabel(v: string): string {
  return VISIBILITIES.find((x) => x.value === v)?.label ?? VISIBILITIES[0].label;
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

// ---------- Folders (Roadmap 6.1) ----------

type FolderRow = { id: number; parent_id: number | null; is_folder?: number | boolean; title: string };

/** Ids of everything inside a folder, at any depth (not the folder itself). */
export function insideFolder(rows: FolderRow[], folderId: number): Set<number> {
  const out = new Set<number>();
  const queue = [folderId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const r of rows) {
      if (r.parent_id === cur && !out.has(r.id) && r.id !== folderId) {
        out.add(r.id);
        queue.push(r.id);
      }
    }
  }
  return out;
}

/** The folders from the top level down to (and including) this folder, for a breadcrumb trail. */
export function folderTrail<T extends FolderRow>(rows: T[], folderId: number | null): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const trail: T[] = [];
  const seen = new Set<number>();
  let cur = folderId ? byId.get(folderId) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    trail.unshift(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return trail;
}

/** Every folder as "Parent / Child" labels, for a "Move to folder" list. */
export function folderOptions<T extends FolderRow>(rows: T[]): { id: number; label: string }[] {
  const folders = rows.filter((r) => r.is_folder);
  return folders
    .map((f) => ({ id: f.id, label: folderTrail(rows, f.id).map((x) => x.title).join(" / ") }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
