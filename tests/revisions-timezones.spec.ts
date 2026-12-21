import "./sample-data";
import { expect, test } from "@playwright/test";
import { describeRepeat, formatEventWhen, repeatOccurrences } from "../src/lib/events";
import { formTimeToUtc, utcToZonedWallTime, zonedWallTimeToUtc } from "../src/lib/timezones";

// Client revisions (2026-12-21): event time zones. Each person sees events in their own time zone,
// with the zone shown; the add form's Time zone is filled from the browser and can be changed;
// times are stored in UTC. /stewards/events?new=1&circle=<slug> opens the form for that circle.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.14.${process.pid % 250}.${++visitor}` });

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
}

test("wall times in a zone become UTC, daylight saving included", () => {
  expect(zonedWallTimeToUtc("2027-01-12T14:00", "America/Toronto")).toBe("2027-01-12T19:00:00Z");
  expect(zonedWallTimeToUtc("2027-07-12T14:00", "America/Toronto")).toBe("2027-07-12T18:00:00Z");
  expect(zonedWallTimeToUtc("2027-01-12T09:00", "Asia/Kolkata")).toBe("2027-01-12T03:30:00Z");
  // 2:30 a.m. doesn't exist on the spring-forward day; it moves to 3:30 (EDT).
  expect(zonedWallTimeToUtc("2027-03-14T02:30", "America/Toronto")).toBe("2027-03-14T07:30:00Z");
  expect(utcToZonedWallTime("2027-07-12T18:00:00Z", "America/Toronto")).toBe("2027-07-12T14:00");
  // Values that already name their offset are kept as that instant.
  expect(formTimeToUtc("2027-03-10T17:00:00Z", "America/Toronto")).toBe("2027-03-10T17:00:00Z");
  expect(formTimeToUtc("not a time", "UTC")).toBeNull();
  // Plain text for reminders and notes uses the event's own zone; UTC events read as before.
  expect(formatEventWhen({ starts_at: "2027-01-12T19:00:00Z", ends_at: "2027-01-12T20:00:00Z", time_zone: "America/Toronto" })).toBe(
    "2027-01-12 14:00–15:00 EST",
  );
  expect(formatEventWhen({ starts_at: "2027-01-12T19:00:00Z", ends_at: null })).toBe("2027-01-12 19:00 UTC");
});

test("repeating events keep their local time across daylight saving", () => {
  // 2 p.m. Toronto, weekly; clocks change on 2027-03-14.
  const weekly = repeatOccurrences("2027-03-02T19:00:00Z", "2027-03-02T20:00:00Z", "weekly", "2027-03-23", "America/Toronto");
  expect(weekly.map((o) => o.startsAt)).toEqual([
    "2027-03-02T19:00:00Z",
    "2027-03-09T19:00:00Z",
    "2027-03-16T18:00:00Z",
    "2027-03-23T18:00:00Z",
  ]);
  expect(weekly[3].endsAt).toBe("2027-03-23T19:00:00Z");
  // 9 p.m. Monday in Vancouver is Tuesday in UTC: the weekday follows the event's zone.
  expect(describeRepeat("weekly", "2027-01-12T05:00:00Z", null, "America/Vancouver")).toBe("Weekly on Mondays");
});

test("the API reads typed times in the chosen zone and rejects unknown zones", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  const base = { title: `TZ api ${Date.now()}`, visibility: "stewards", eventType: "internal", location: "Online" };
  const bad = await page.request.post("/api/events", {
    data: { ...base, startsAt: "2027-02-10T09:00", timeZone: "Mars/Olympus" },
  });
  expect(bad.status()).toBe(400);
  const ok = await page.request.post("/api/events", {
    data: { ...base, startsAt: "2027-02-10T09:00", endsAt: "2027-02-10T10:00", timeZone: "America/Chicago" },
  });
  expect(ok.status()).toBe(201);
  const { id } = await ok.json();
  const html = (await (await page.request.get("/stewards/events")).text()).replace(/&quot;|&#34;/g, '"');
  const row = html.match(new RegExp(`\\{"id":${id},[^}]*\\}`))?.[0] ?? "";
  expect(row).toContain('"startsAt":"2027-02-10T15:00:00Z"');
  expect(row).toContain('"timeZone":"America/Chicago"');
});

test("the form's time zone comes from the browser, and others see the event in their own zone", async ({ browser }) => {
  const title = `Time zone check ${Date.now()}`;

  // (Chicago: British Columbia, Alberta and Manitoba are on permanent daylight time in current time zone data.)
  // An organiser in Chicago adds an event at 9:00 a.m. their time.
  const chicago = await browser.newContext({ timezoneId: "America/Chicago", locale: "en-US" });
  const organiser = await chicago.newPage();
  await signIn(organiser, "admin@weallcanada.local");
  await organiser.goto("/stewards/events?new=1&circle=central");
  const form = organiser.locator("#event-form");
  await expect(form).toBeVisible();
  await expect(form.locator('select[name="timeZone"]')).toHaveValue("America/Chicago");
  // ?new=1&circle=<slug> chose that circle.
  const centralId = await form.locator('select[name="circleId"] option[data-slug="central"]').getAttribute("value");
  expect(centralId).toBeTruthy();
  await expect(form.locator('select[name="circleId"]')).toHaveValue(centralId!);

  await form.locator('input[name="title"]').fill(title);
  await form.locator('input[name="eventType"][value="internal"]').check();
  await form.locator('input[name="visibility"][value="stewards"]').check();
  await form.locator('input[name="startsAt"]').fill("2027-02-10T09:00");
  await form.locator('input[name="endsAt"]').fill("2027-02-10T10:00");
  await form.getByRole("button", { name: "Create event" }).click();
  const mine = organiser.locator(".event-item", { hasText: title });
  await expect(mine.locator(".event-item__when")).toContainText("9:00");
  await expect(mine.locator(".event-item__when")).toContainText("CST");

  // The Edit form shows the times in the event's saved zone.
  await mine.getByRole("button", { name: "Edit" }).click();
  const edit = organiser.locator("#edit-event-form");
  await expect(edit.locator('input[name="startsAt"]')).toHaveValue("2027-02-10T09:00");
  await expect(edit.locator('select[name="timeZone"]')).toHaveValue("America/Chicago");
  await chicago.close();

  // A steward in Toronto sees it at 10 a.m., Eastern time, with the zone named.
  const toronto = await browser.newContext({ timezoneId: "America/Toronto", locale: "en-US" });
  const viewer = await toronto.newPage();
  await signIn(viewer, "alex@weallcanada.local");
  await viewer.goto("/stewards/events");
  await expect(viewer.locator("[data-viewer-time-zone]")).toHaveText("America/Toronto");
  const item = viewer.locator(".event-item", { hasText: title });
  await expect(item.locator(".event-item__when")).toContainText("10:00");
  await expect(item.locator(".event-item__when")).toContainText("11:00");
  await expect(item.locator(".event-item__when")).toContainText("EST");
  await toronto.close();
});
