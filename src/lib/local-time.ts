// Browser side of <LocalTime> (time zones, 2026-12-21): rewrites every
//   <time datetime="<UTC ISO>" data-local-time="datetime|time|date|range" [data-end="<UTC ISO>"] [data-tz="<IANA>"]>
// into the viewer's own time zone with its short name ("Mon, Dec 21, 2:00 PM EST").
// Loaded on every page by layouts/Base.astro. Content added later is picked up automatically
// (MutationObserver); window.renderLocalTimes(root) can also be called directly.
// Elements with data-viewer-time-zone get the viewer's zone name as their text.

export function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

const DONE = "localTimeDone";

function formatOne(el: HTMLTimeElement): void {
  const start = new Date(el.getAttribute("datetime") ?? "");
  if (Number.isNaN(start.getTime())) return;
  const kind = el.dataset.localTime || "datetime";
  const sameYear = start.getFullYear() === new Date().getFullYear();
  const day: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  };
  const time: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  let text = "";
  if (kind === "date") {
    text = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(start);
  } else if (kind === "time") {
    text = new Intl.DateTimeFormat(undefined, time).format(start);
  } else if (kind === "range" && el.dataset.end) {
    const end = new Date(el.dataset.end);
    const fmt = new Intl.DateTimeFormat(undefined, { ...day, ...time });
    if (Number.isNaN(end.getTime())) text = fmt.format(start);
    else if (typeof (fmt as { formatRange?: unknown }).formatRange === "function") {
      text = (fmt as Intl.DateTimeFormat & { formatRange(a: Date, b: Date): string }).formatRange(start, end);
    } else {
      const sameDay = start.toDateString() === end.toDateString();
      text = `${fmt.format(start)} – ${sameDay ? new Intl.DateTimeFormat(undefined, time).format(end) : fmt.format(end)}`;
    }
  } else {
    text = new Intl.DateTimeFormat(undefined, { ...day, ...time }).format(start);
  }
  el.textContent = text;
  // The organiser's own time, as a tooltip, when it was set in another zone.
  const tz = el.dataset.tz;
  if (tz && tz !== viewerTimeZone()) {
    try {
      const theirs = new Intl.DateTimeFormat(undefined, { ...day, ...time, timeZone: tz }).format(start);
      el.title = `${theirs} in the organiser's time zone (${tz.replace(/_/g, " ")})`;
    } catch {
      // Unknown zone: no tooltip.
    }
  }
  el.dataset[DONE] = "1";
}

export function renderLocalTimes(root: Document | Element = document): void {
  const list: Element[] = [];
  if (root instanceof Element && root.matches("[data-local-time], [data-viewer-time-zone]")) list.push(root);
  list.push(...root.querySelectorAll("[data-local-time], [data-viewer-time-zone]"));
  for (const el of list) {
    if (!(el instanceof HTMLElement) || el.dataset[DONE]) continue;
    if (el.hasAttribute("data-viewer-time-zone")) {
      el.textContent = viewerTimeZone().replace(/_/g, " ");
      el.dataset[DONE] = "1";
      continue;
    }
    if (el instanceof HTMLTimeElement) formatOne(el);
  }
}

export function startLocalTimes(): void {
  renderLocalTimes(document);
  (window as unknown as { renderLocalTimes: typeof renderLocalTimes }).renderLocalTimes = renderLocalTimes;
  // Scripts that insert times (e.g. the dashboard's pop-ups) can also ask for a refresh:
  // document.dispatchEvent(new CustomEvent("local-time:refresh"))
  document.addEventListener("local-time:refresh", () => renderLocalTimes(document));
  if (typeof MutationObserver === "undefined") return;
  new MutationObserver((records) => {
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        if (n instanceof Element) renderLocalTimes(n);
      });
    }
  }).observe(document.body, { childList: true, subtree: true });
}
