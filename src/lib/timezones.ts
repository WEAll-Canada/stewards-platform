// Event time zones (client request 2026-12-21). Event times are stored as UTC instants
// ("2026-12-21T19:00:00Z"); each event also remembers the IANA zone it was typed in. These
// helpers convert between a wall-clock time in a zone and a UTC instant (daylight saving
// included), and format a UTC instant in a zone with its short name ("2:00 p.m. EST").
// They only use Intl, which Cloudflare Workers and browsers both support with full zone data.

export const DEFAULT_TIME_ZONE = "UTC";

/** True if `tz` is a time zone name Intl understands, e.g. "America/Toronto" or "UTC". */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** A usable zone: the given one if valid, otherwise UTC. */
export function safeTimeZone(tz: unknown): string {
  return isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(tz, f);
  }
  return f;
}

/** The wall-clock time in `tz` at this instant, as milliseconds "as if it were UTC". */
function wallMs(utcMs: number, tz: string): number {
  const p: Record<string, number> = {};
  for (const part of partsFormatter(tz).formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const hour = p.hour === 24 ? 0 : p.hour;
  return Date.UTC(p.year, p.month - 1, p.day, hour, p.minute, p.second);
}

/** The zone's offset from UTC at this instant, in milliseconds (EST: -5h). */
export function zoneOffsetMs(utcMs: number, tz: string): number {
  return wallMs(utcMs, tz) - Math.floor(utcMs / 1000) * 1000;
}

const isoZ = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

/** A wall-clock time ("YYYY-MM-DDTHH:mm") as "fake UTC" milliseconds, or NaN. */
export function wallToFakeUtcMs(wall: string): number {
  const m = WALL_RE.exec(wall.trim());
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
}

/**
 * The UTC instant for "fake UTC" wall milliseconds in a zone. A time skipped by a
 * spring-forward change is moved forward by the gap (2:30 becomes 3:30); a time that happens
 * twice in the fall uses the first one.
 */
export function fakeUtcMsToInstant(fake: number, tz: string): number {
  const first = fake - zoneOffsetMs(fake, tz);
  const second = fake - zoneOffsetMs(first, tz);
  if (first === second) return first;
  // Two candidates: keep one whose wall time matches; prefer the earlier.
  const okFirst = wallMs(first, tz) === fake;
  const okSecond = wallMs(second, tz) === fake;
  if (okFirst && okSecond) return Math.min(first, second);
  if (okSecond) return second;
  if (okFirst) return first;
  // In a gap: use the offset from before the change.
  return Math.max(first, second);
}

/** "2026-12-21T14:00" typed in `tz` → "2026-12-21T19:00:00Z". Null if it isn't a wall time. */
export function zonedWallTimeToUtc(wall: string, tz: string): string | null {
  const fake = wallToFakeUtcMs(wall);
  if (Number.isNaN(fake)) return null;
  return isoZ(fakeUtcMsToInstant(fake, safeTimeZone(tz)));
}

/** A UTC instant shown as a wall-clock time in `tz`, "YYYY-MM-DDTHH:mm" (for datetime-local inputs). */
export function utcToZonedWallTime(iso: string, tz: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(wallMs(ms, safeTimeZone(tz))).toISOString().slice(0, 16);
}

/**
 * Turn a time from a form into a stored UTC instant. A plain wall time ("2026-12-21T14:00") is
 * read in `tz`; a value that already names its offset ("…Z", "…-05:00") is kept as that instant.
 * Returns null if it isn't a valid time.
 */
export function formTimeToUtc(value: string, tz: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (WALL_RE.test(v)) return zonedWallTimeToUtc(v, tz);
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? null : isoZ(ms);
}

/** The zone's short name at this instant, e.g. "EST", "PDT" or "GMT+1". */
export function zoneAbbreviation(iso: string, tz: string): string {
  const zone = safeTimeZone(tz);
  if (zone === "UTC" || zone === "Etc/UTC") return "UTC";
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(new Date(iso))
      .find((p) => p.type === "timeZoneName");
    return part?.value ?? zone;
  } catch {
    return zone;
  }
}

/**
 * An event's time in its own zone, for notices, reminders and meeting notes, e.g.
 * "2026-12-21 14:00–15:00 EST". Same shape as the old UTC text, so UTC events read as before.
 */
export function formatWhenInZone(startsAt: string, endsAt: string | null | undefined, tz: string | null | undefined): string {
  const zone = safeTimeZone(tz);
  const s = utcToZonedWallTime(startsAt, zone).replace("T", " ");
  const abbr = zoneAbbreviation(startsAt, zone);
  if (!s) return startsAt;
  if (!endsAt) return `${s} ${abbr}`;
  const e = utcToZonedWallTime(endsAt, zone).replace("T", " ");
  if (s.slice(0, 10) === e.slice(0, 10)) return `${s}–${e.slice(11, 16)} ${abbr}`;
  return `${s} → ${e} ${abbr}`;
}

/** Zone names for the form's picker (the browser fills the full list where it can). */
export const COMMON_TIME_ZONES = [
  "UTC",
  "America/St_Johns",
  "America/Halifax",
  "America/Toronto",
  "America/Winnipeg",
  "America/Regina",
  "America/Edmonton",
  "America/Vancouver",
  "America/Whitehorse",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Paris",
  "Asia/Tokyo",
  "Australia/Sydney",
];
