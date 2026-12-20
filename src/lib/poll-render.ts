// Poll results as HTML (Roadmap 8.5). Used on the server (first view) and in the browser (live
// updates in meeting notes), so both always look the same. Everything is escaped.
import type { PollResults } from "./db";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderPollResults(results: PollResults, opts: { kind: string; recipients: number }): string {
  const answered = `${results.responders} of ${opts.recipients} ${opts.recipients === 1 ? "person" : "people"} answered`;
  let html = `<p class="meta poll-count" data-poll-count>${esc(answered)}</p>`;
  if (opts.kind !== "text") {
    const total = Math.max(1, results.responders);
    html += `<ul class="poll-bars">`;
    for (const o of results.options) {
      const pct = Math.round((o.count / total) * 100);
      html +=
        `<li class="poll-bar" data-poll-option="${o.id}">` +
        `<span class="poll-bar__label">${esc(o.label)}</span>` +
        `<span class="poll-bar__track" aria-hidden="true"><span class="poll-bar__fill" style="width:${pct}%"></span></span>` +
        `<span class="poll-bar__num">${o.count} (${pct}%)</span>` +
        (o.names.length ? `<span class="poll-bar__names meta">${esc(o.names.join(", "))}</span>` : "") +
        `</li>`;
    }
    html += `</ul>`;
  }
  if (results.texts.length) {
    html += `<ul class="poll-texts">`;
    for (const t of results.texts) {
      html += `<li><q>${esc(t.answer)}</q>${t.name ? ` <span class="meta">— ${esc(t.name)}</span>` : ""}</li>`;
    }
    html += `</ul>`;
  } else if (opts.kind === "text") {
    html += `<p class="meta">No answers yet.</p>`;
  }
  return html;
}
