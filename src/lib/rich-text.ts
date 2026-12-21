// Rich text cleaning (Roadmap standing rule; Q0.1: a simple editor without a library for now).
// No SQL and no DOM here: runs on the server (Cloudflare Workers) and in tests.
//
// cleanRichText() keeps an allow-list of tags and drops everything else:
// - allowed: p, br, strong/b, em/i, u, h3, h4, ul, ol, li, blockquote, a
// - every attribute is dropped except a safe href on links (http, https, mailto)
// - script, style and similar tags are removed together with their contents
// - tags are re-balanced so nothing leaks out of the box
// Call it before saving AND before showing, so older or hand-edited rows stay safe too.

// 2026-12-21: also img (pictures in circle About text and Text / Photo widgets), with a safe src
// (http, https or this site) and alt only.
const ALLOWED = new Set(["p", "br", "strong", "em", "u", "h3", "h4", "ul", "ol", "li", "blockquote", "a", "img"]);
const RENAME: Record<string, string> = { b: "strong", i: "em", h1: "h3", h2: "h3", h5: "h4", h6: "h4", div: "p" };
const VOID = new Set(["br", "img"]);
/** Tags whose contents are dropped too, not just the tag. */
const DROP_WITH_CONTENT = new Set([
  "script", "style", "iframe", "object", "embed", "template", "noscript", "textarea", "select",
  "svg", "math", "head", "title", "frame", "frameset", "xmp", "plaintext", "noembed", "applet",
]);

const ENTITY = /^&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/i;

function escapeText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "&") {
      const m = text.slice(i).match(ENTITY);
      if (m) {
        out += m[0];
        i += m[0].length - 1;
      } else out += "&amp;";
    } else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else out += ch;
  }
  return out;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&#(\d+);?/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);?/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n")
    .replace(/&amp;/gi, "&");
}

/** Returns a safe link target, or null. Only http(s), mailto, and relative links on this site. */
export function safeHref(raw: string): string | null {
  const decoded = decodeEntities(raw).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (!decoded) return null;
  if (/^(https?:|mailto:)/i.test(decoded)) return decoded;
  if (/^\/(?!\/)/.test(decoded) || decoded.startsWith("#")) return decoded;
  return null;
}

function hrefFrom(attrs: string): string | null {
  const m = attrs.match(/(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
  if (!m) return null;
  return safeHref(m[1] ?? m[2] ?? m[3] ?? "");
}

function attrFrom(attrs: string, attr: string): string | null {
  const m = attrs.match(new RegExp(`(?:^|\\s)${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, "i"));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : null;
}

/** A picture's address, or null: only http(s) and paths on this site (no data: or javascript:). */
function imgSrcFrom(attrs: string): string | null {
  const raw = attrFrom(attrs, "src");
  if (!raw) return null;
  const src = raw.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (/^https?:\/\//i.test(src) || /^\/(?!\/)/.test(src)) return src;
  return null;
}

const MAX_DEPTH = 20;

export function cleanRichText(input: string): string {
  const html = String(input ?? "");
  const out: string[] = [];
  const stack: string[] = [];
  let dropping: string | null = null;
  const tagRe = /<!--[\s\S]*?(?:-->|$)|<\/?([a-zA-Z][a-zA-Z0-9]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>|<![^>]*>|<\?[^>]*>/g;
  let last = 0;
  let m: RegExpExecArray | null;

  const closeTo = (name: string) => {
    const at = stack.lastIndexOf(name);
    if (at === -1) return;
    while (stack.length > at) out.push(`</${stack.pop()}>`);
  };

  while ((m = tagRe.exec(html))) {
    if (!dropping && m.index > last) out.push(escapeText(html.slice(last, m.index)));
    last = tagRe.lastIndex;
    const raw = m[0];
    const rawName = (m[1] ?? "").toLowerCase();
    if (!rawName) continue; // comment, doctype, processing instruction
    const closing = raw.startsWith("</");

    if (dropping) {
      if (closing && rawName === dropping) dropping = null;
      continue;
    }
    if (DROP_WITH_CONTENT.has(rawName)) {
      if (!closing && !/\/\s*>$/.test(raw)) dropping = rawName;
      continue;
    }

    const name = RENAME[rawName] ?? rawName;
    if (!ALLOWED.has(name)) continue; // drop the tag, keep its text

    if (closing) {
      if (!VOID.has(name)) closeTo(name);
      continue;
    }
    if (name === "img") {
      const src = imgSrcFrom(m[2] ?? "");
      if (src) {
        const alt = (attrFrom(m[2] ?? "", "alt") ?? "").slice(0, 200);
        out.push(`<img src="${escapeText(src)}" alt="${escapeText(alt)}" loading="lazy">`);
      }
      continue;
    }
    if (VOID.has(name)) {
      out.push(`<${name}>`);
      continue;
    }
    if (stack.length >= MAX_DEPTH) continue;
    // Block tags close an open paragraph, as browsers do.
    if (name !== "a" && name !== "strong" && name !== "em" && name !== "u" && stack.includes("p")) closeTo("p");
    if (name === "li" && stack[stack.length - 1] === "li") closeTo("li");
    if (name === "a") {
      if (stack.includes("a")) closeTo("a");
      const href = hrefFrom(m[2] ?? "");
      out.push(href ? `<a href="${escapeText(href)}" rel="noopener noreferrer nofollow" target="_blank">` : "<a>");
    } else {
      out.push(`<${name}>`);
    }
    stack.push(name);
  }
  if (!dropping && last < html.length) out.push(escapeText(html.slice(last)));
  while (stack.length) out.push(`</${stack.pop()}>`);

  return out
    .join("")
    .replace(/<a>([\s\S]*?)<\/a>/g, "$1")
    .replace(/<(p|h3|h4|blockquote|strong|em|u)>(\s|<br>|&nbsp;)*<\/\1>/g, "")
    // An empty bullet the writer left (<li><br></li>, like the About this circle starter text) stays.
    .replace(/<li>(\s|&nbsp;)*<\/li>/g, "")
    .replace(/<(ul|ol)>\s*<\/\1>/g, "")
    .trim();
}

/** The words only, for length checks and short previews. */
export function richTextToPlain(html: string): string {
  return decodeEntities(
    String(html ?? "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|h3|h4|li|blockquote)>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"'),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when the box has no words in it. */
export function richTextIsEmpty(html: string): boolean {
  return richTextToPlain(html).length === 0;
}

/** Longest rich text box we keep (characters of HTML). */
export const RICH_TEXT_MAX = 20000;
