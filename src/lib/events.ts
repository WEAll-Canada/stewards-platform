import type { EventRow } from "./db";

export function eventEndMs(e: Pick<EventRow, "starts_at" | "ends_at">): number {
  if (e.ends_at) return Date.parse(e.ends_at);
  return Date.parse(e.starts_at) + 60 * 60 * 1000;
}

export function isOngoing(e: Pick<EventRow, "starts_at" | "ends_at">, now = Date.now()): boolean {
  const start = Date.parse(e.starts_at);
  return start <= now && now <= eventEndMs(e);
}

export function isToday(e: Pick<EventRow, "starts_at" | "ends_at">, now = new Date()): boolean {
  const day = now.toISOString().slice(0, 10);
  const startDay = e.starts_at.slice(0, 10);
  const endDay = (e.ends_at ?? e.starts_at).slice(0, 10);
  return startDay <= day && day <= endDay;
}

export function isUpcoming(e: Pick<EventRow, "starts_at" | "ends_at">, now = Date.now()): boolean {
  return eventEndMs(e) >= now;
}

export function formatEventWhen(e: Pick<EventRow, "starts_at" | "ends_at">): string {
  const start = e.starts_at.slice(0, 16).replace("T", " ");
  if (!e.ends_at) return `${start} UTC`;
  const end = e.ends_at.slice(0, 16).replace("T", " ");
  if (e.starts_at.slice(0, 10) === e.ends_at.slice(0, 10)) {
    return `${start}–${e.ends_at.slice(11, 16)} UTC`;
  }
  return `${start} → ${end} UTC`;
}

export function buildMonthGrid(year: number, monthIndex: number) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startPad = first.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: { date: string | null; day: number | null }[] = [];
  for (let i = 0; i < startPad; i++) cells.push({ date: null, day: null });
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ date, day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, day: null });
  return cells;
}

// ---------------------------------------------------------------------------
// Roadmap Phase 5a: event types (5.1, Q5.1), audience (5.2), Add to Google Calendar (5.6).

export const EVENT_TYPES = [
  { value: "internal", label: "Internal meeting", hint: "The circle's own meeting" },
  { value: "external", label: "External meeting", hint: "With people or groups outside the circle" },
  { value: "loose", label: "Loose meeting", hint: "Informal; can belong to a pod" },
] as const;
export type EventType = (typeof EVENT_TYPES)[number]["value"];

export const EVENT_SUB_LABELS = [
  { value: "presentation", label: "Presentation" },
  { value: "tea_chat", label: "Tea chat" },
  { value: "workshop", label: "Workshop" },
  { value: "external_event", label: "External event" },
  { value: "other", label: "Other" },
] as const;
export type EventSubLabel = (typeof EVENT_SUB_LABELS)[number]["value"] | "";

export const EVENT_AUDIENCES = [
  { value: "circle", label: "Circle members only" },
  { value: "stewards", label: "All stewards" },
  { value: "public", label: "Public (anyone)" },
] as const;
export type EventAudience = (typeof EVENT_AUDIENCES)[number]["value"];

export function isEventType(v: unknown): v is EventType {
  return EVENT_TYPES.some((t) => t.value === v);
}
export function isEventSubLabel(v: unknown): v is EventSubLabel {
  return v === "" || EVENT_SUB_LABELS.some((t) => t.value === v);
}
export function isEventAudience(v: unknown): v is EventAudience {
  return EVENT_AUDIENCES.some((t) => t.value === v);
}

export function eventTypeLabel(v: string): string {
  return EVENT_TYPES.find((t) => t.value === v)?.label ?? "Internal meeting";
}
export function eventSubLabel(v: string): string {
  return EVENT_SUB_LABELS.find((t) => t.value === v)?.label ?? "";
}
export function eventAudienceLabel(v: string): string {
  return EVENT_AUDIENCES.find((t) => t.value === v)?.label ?? "All stewards";
}

function googleDate(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** A pre-filled Google Calendar "add event" link (5.6). */
export function googleCalendarUrl(
  e: Pick<EventRow, "title" | "description" | "location" | "starts_at" | "ends_at">,
): string {
  const end = new Date(eventEndMs(e)).toISOString();
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${googleDate(e.starts_at)}/${googleDate(end)}`,
    details: e.description ?? "",
    location: e.location ?? "",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// Roadmap 5.5 / Q5.5: repeating events.

export const REPEAT_RULES = [
  { value: "weekly", label: "Weekly" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Monthly (same weekday)" },
] as const;
export type RepeatRule = (typeof REPEAT_RULES)[number]["value"];

/** Most meetings one series can create, and how far ahead it can run. */
export const MAX_OCCURRENCES = 60;
export const MAX_REPEAT_DAYS = 2 * 366;

export function isRepeatRule(v: unknown): v is RepeatRule {
  return REPEAT_RULES.some((r) => r.value === v);
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDINALS = ["1st", "2nd", "3rd", "4th", "last"];

/** Which weekday of the month a date is: n is 1–4, or 5 for "last" (5th weeks count as last). */
function nthWeekday(d: Date): { n: number; weekday: number } {
  return { n: Math.min(5, Math.ceil(d.getUTCDate() / 7)), weekday: d.getUTCDay() };
}

/** The date of the nth (or last, n = 5) weekday in a month, keeping the time of day from `time`. */
function nthWeekdayOf(year: number, month: number, n: number, weekday: number, time: Date): Date {
  const at = (day: number) =>
    new Date(Date.UTC(year, month, day, time.getUTCHours(), time.getUTCMinutes(), time.getUTCSeconds()));
  if (n === 5) {
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    let day = last;
    while (at(day).getUTCDay() !== weekday) day--;
    return at(day);
  }
  let day = 1;
  while (at(day).getUTCDay() !== weekday) day++;
  return at(day + (n - 1) * 7);
}

/** Plain words for a repeat, e.g. "Monthly on the 2nd Tuesday until 2027-06-30". */
export function describeRepeat(rule: string, startsAt: string, until: string | null): string {
  const start = new Date(startsAt);
  let what = "";
  if (rule === "weekly") what = `Weekly on ${WEEKDAYS[start.getUTCDay()]}s`;
  else if (rule === "biweekly") what = `Every 2 weeks on ${WEEKDAYS[start.getUTCDay()]}s`;
  else if (rule === "monthly") {
    const { n, weekday } = nthWeekday(start);
    what = `Monthly on the ${ORDINALS[n - 1]} ${WEEKDAYS[weekday]}`;
  } else return "";
  return until ? `${what} until ${until.slice(0, 10)}` : what;
}

/**
 * Start and end times of every meeting in a series, the first one included. `until` is a date
 * (YYYY-MM-DD); meetings starting on that day still count. Capped at MAX_OCCURRENCES.
 */
export function repeatOccurrences(
  startsAt: string,
  endsAt: string | null,
  rule: RepeatRule,
  until: string,
): { startsAt: string; endsAt: string | null }[] {
  const first = new Date(startsAt);
  const length = endsAt ? Date.parse(endsAt) - first.getTime() : null;
  const lastMs = Date.parse(`${until.slice(0, 10)}T23:59:59Z`);
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const { n, weekday } = nthWeekday(first);
  const out: { startsAt: string; endsAt: string | null }[] = [];
  for (let i = 0; out.length < MAX_OCCURRENCES; i++) {
    let d: Date;
    if (rule === "monthly") {
      d = nthWeekdayOf(first.getUTCFullYear(), first.getUTCMonth() + i, n, weekday, first);
    } else {
      d = new Date(first.getTime() + i * (rule === "weekly" ? 7 : 14) * 86400000);
    }
    if (d.getTime() > lastMs) break;
    out.push({ startsAt: iso(d), endsAt: length === null ? null : iso(new Date(d.getTime() + length)) });
  }
  return out;
}
