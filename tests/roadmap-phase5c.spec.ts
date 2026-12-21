import "./sample-data";
import { expect, request as playwrightRequest, test } from "@playwright/test";

// Roadmap Phase 5c (src/docs/ROADMAP.md): editing events with "this one or all" (5.5, Q5.9, Q5.10),
// pause and cancel (Q5.11), on-site reminders and notices (5.10, Q5.6, Q5.12) and the private
// calendar subscription (5.7).
//
// Sample people: Samir (101) and Theo (116) are plain stewards; Maya (100) is a plain member of
// Knowledge Building (circle 2), whose Leader is Noah (103).

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.9.${process.pid % 250}.${++visitor}` });
async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const page = async (request: any, cookie: string, path: string) =>
  (await request.get(path, { headers: { cookie } })).text();
const create = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/events", { headers: json(cookie), data });
const manage = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/events/manage", { headers: json(cookie), data });
const rsvp = (request: any, cookie: string, eventId: number, status = "going") =>
  request.post("/api/events/rsvp", { headers: json(cookie), data: { eventId, status } });

/** A connection with no sign-in cookie (the shared one keeps cookies from earlier logins). */
const signedOut = (baseURL: string | undefined) => playwrightRequest.newContext({ baseURL });

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const base = {
  description: "Test event",
  location: "Online",
  visibility: "stewards",
  eventType: "internal",
  subLabel: "",
  circleId: null,
};
const editOf = (e: Record<string, unknown>, changes: Record<string, unknown>) => ({ ...base, ...e, ...changes });

/** The start times the Events page shows a manager (from each event's Edit data). */
function startTimes(html: string): Map<number, string> {
  const text = html.replace(/&quot;/g, '"').replace(/&#34;/g, '"');
  const out = new Map<number, string>();
  for (const m of text.matchAll(/\{"id":(\d+),"title":"[^"]*","description":"[^"]*","startsAt":"([^"]+)"/g)) {
    out.set(Number(m[1]), m[2]);
  }
  return out;
}

test("Q5.9/Q5.10: the creator and approvers can edit; others can't; a steward's own edit stays up", async ({ request }) => {
  const samir = await login(request, "samir@demo.weall.local");
  const admin = await login(request, "admin@weallcanada.local");
  const theo = await login(request, "theo@demo.weall.local");
  const title = `Samir reading circle ${Date.now()}`;
  const event = { ...base, title, startsAt: "2027-04-06T18:00:00Z", endsAt: "2027-04-06T19:00:00Z" };

  const res = await create(request, samir, event);
  expect(res.status()).toBe(201);
  const { id, status } = await res.json();
  expect(status).toBe("pending");
  expect((await request.post("/api/events/review", { headers: json(admin), data: { eventId: id, decision: "approved" } })).status()).toBe(200);

  // Theo can't edit, pause or cancel it; he sees no Edit button for it.
  expect((await manage(request, theo, editOf(event, { action: "edit", eventId: id, title: "Hijacked" }))).status()).toBe(403);
  expect((await manage(request, theo, { action: "cancel", eventId: id })).status()).toBe(403);
  expect(await page(request, theo, "/stewards/events")).not.toContain(`"id":${id},`.replace(/"/g, "&quot;"));

  // Samir edits his own approved event: it stays approved and visible to Theo.
  const renamed = `${title} (renamed)`;
  const edit = await manage(request, samir, editOf(event, { action: "edit", eventId: id, title: renamed }));
  expect(edit.status()).toBe(200);
  expect((await edit.json()).status).toBe("approved");
  expect(await page(request, theo, "/stewards/events")).toContain(renamed);

  // Bad input is refused.
  expect((await manage(request, samir, editOf(event, { action: "edit", eventId: id, title: "" }))).status()).toBe(400);
  expect(
    (await manage(request, samir, editOf(event, { action: "edit", eventId: id, endsAt: "2027-04-06T17:00:00Z" }))).status(),
  ).toBe(400);

  // Moving it into a circle he isn't in is refused.
  expect((await manage(request, samir, editOf(event, { action: "edit", eventId: id, circleId: 2 }))).status()).toBe(403);

  // The admin can edit anyone's event.
  expect((await manage(request, admin, editOf(event, { action: "edit", eventId: id, title: renamed, location: "Zoom" }))).status()).toBe(200);
});

test("5.5: editing a repeating event changes only this meeting, or this and all upcoming ones", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const theo = await login(request, "theo@demo.weall.local");
  const title = `Weekly sync ${Date.now()}`;
  const event = { ...base, title, startsAt: "2027-05-04T17:00:00Z", endsAt: "2027-05-04T18:00:00Z" };
  const res = await create(request, admin, { ...event, repeat: "weekly", repeatUntil: "2027-05-18" });
  expect(res.status()).toBe(201);
  const { id, count } = await res.json();
  expect(count).toBe(3);

  // The series' meetings are added one after another.
  const ids = [id, id + 1, id + 2];
  const before = startTimes(await page(request, admin, "/stewards/events"));
  expect(ids.map((k) => before.get(k))).toEqual(["2027-05-04T17:00:00Z", "2027-05-11T17:00:00Z", "2027-05-18T17:00:00Z"]);
  expect((await rsvp(request, theo, ids[2])).status()).toBe(200);

  // Only this meeting: the second one moves to 19:00; the others stay.
  const one = await manage(request, admin, editOf(event, { action: "edit", eventId: ids[1], scope: "one", startsAt: "2027-05-11T19:00:00Z", endsAt: "2027-05-11T20:00:00Z" }));
  expect(one.status()).toBe(200);
  expect((await one.json()).count).toBe(1);
  let after = startTimes(await page(request, admin, "/stewards/events"));
  expect(after.get(ids[0])).toBe("2027-05-04T17:00:00Z");
  expect(after.get(ids[1])).toBe("2027-05-11T19:00:00Z");
  expect(after.get(ids[2])).toBe("2027-05-18T17:00:00Z");

  // All: the first meeting moves an hour later, and every meeting moves by the same hour.
  const all = await manage(request, admin, editOf(event, { action: "edit", eventId: ids[0], scope: "all", title: `${title} (new time)`, startsAt: "2027-05-04T18:00:00Z", endsAt: "2027-05-04T19:30:00Z" }));
  expect(all.status()).toBe(200);
  expect((await all.json()).count).toBe(3);
  after = startTimes(await page(request, admin, "/stewards/events"));
  expect(after.get(ids[0])).toBe("2027-05-04T18:00:00Z");
  expect(after.get(ids[1])).toBe("2027-05-11T20:00:00Z");
  expect(after.get(ids[2])).toBe("2027-05-18T18:00:00Z");

  // Theo RSVP'd to the third one, so he gets a notice that it changed.
  const dash = await page(request, theo, "/stewards/dashboard");
  expect(dash).toContain(`${title} (new time) (all upcoming meetings) changed`);
});

test("Q5.11: pausing stops RSVPs until resumed; cancelling shows Cancelled, notifies, and can be restored", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const theo = await login(request, "theo@demo.weall.local");
  const title = `Pause and cancel ${Date.now()}`;
  const res = await create(request, admin, { ...base, title, startsAt: "2027-06-01T17:00:00Z", endsAt: null });
  const { id } = await res.json();
  expect((await rsvp(request, theo, id)).status()).toBe(200);

  expect((await manage(request, admin, { action: "pause", eventId: id })).status()).toBe(200);
  let theoPage = await page(request, theo, "/stewards/events");
  expect(theoPage).toContain("data-paused-chip");
  expect((await rsvp(request, theo, id, "maybe")).status()).toBe(404);
  expect(await page(request, theo, "/stewards/dashboard")).toContain(`${title} is paused for now`);

  expect((await manage(request, admin, { action: "resume", eventId: id })).status()).toBe(200);
  expect((await rsvp(request, theo, id, "going")).status()).toBe(200);

  expect((await manage(request, admin, { action: "cancel", eventId: id })).status()).toBe(200);
  theoPage = await page(request, theo, "/stewards/events");
  expect(theoPage).toContain(title);
  expect(theoPage).toContain("data-cancelled-chip");
  expect((await rsvp(request, theo, id)).status()).toBe(404);
  expect(await page(request, theo, "/stewards/dashboard")).toContain(`${title} was cancelled`);
  // A cancelled event can't be edited until restored.
  expect((await manage(request, admin, editOf({ title, startsAt: "2027-06-01T17:00:00Z" }, { action: "edit", eventId: id }))).status()).toBe(409);

  expect((await manage(request, admin, { action: "restore", eventId: id })).status()).toBe(200);
  expect((await rsvp(request, theo, id)).status()).toBe(200);
});

test("Q5.6/Q5.12: reminders 1 day and 1 hour before for people going, shown in the bell and on the Dashboard", async ({
  request,
  baseURL,
}) => {
  const admin = await login(request, "admin@weallcanada.local");
  const theo = await login(request, "theo@demo.weall.local");
  const stamp = Date.now();
  const tomorrow = `Tomorrow test ${stamp}`;
  const soon = `Soon test ${stamp}`;
  const a = await (await create(request, admin, { ...base, title: tomorrow, startsAt: iso(stamp + 20 * 3600000), endsAt: null })).json();
  const b = await (await create(request, admin, { ...base, title: soon, startsAt: iso(stamp + 30 * 60000), endsAt: null })).json();
  // Interested doesn't get reminders; going does.
  expect((await rsvp(request, theo, a.id, "interested")).status()).toBe(200);
  expect(await page(request, theo, "/stewards/dashboard")).not.toContain(`Tomorrow: ${tomorrow}`);
  expect((await rsvp(request, theo, a.id, "going")).status()).toBe(200);
  expect((await rsvp(request, theo, b.id, "going")).status()).toBe(200);

  const dash = await page(request, theo, "/stewards/dashboard");
  expect(dash).toContain(`Tomorrow: ${tomorrow}`);
  expect(dash).toContain(`Starting within the hour: ${soon}`);
  expect(dash).toMatch(/Notifications, \d+ unread/);
  // Shown once, even after reloading.
  const again = await page(request, theo, "/stewards/dashboard");
  expect(again.split(`Tomorrow: ${tomorrow}`).length).toBe(dash.split(`Tomorrow: ${tomorrow}`).length);

  // Mark all read empties the count.
  expect((await request.post("/api/notifications", { headers: json(theo), data: { all: true } })).status()).toBe(200);
  expect(await page(request, theo, "/stewards/dashboard")).not.toMatch(/Notifications, \d+ unread/);
  // Nobody else's notices can be touched, and signed-out requests are refused.
  const anon = await signedOut(baseURL);
  expect((await anon.post("/api/notifications", { headers: asVisitor(), data: { all: true } })).status()).toBe(401);
  await anon.dispose();
});

test("5.7: a private calendar feed shows the person's events without signing in; a new link retires the old one", async ({
  request,
  baseURL,
}) => {
  const anon = await signedOut(baseURL);
  const theo = await login(request, "theo@demo.weall.local");
  const admin = await login(request, "admin@weallcanada.local");
  const stamp = Date.now();
  const open = `Feed open event ${stamp}`;
  const circleOnly = `Feed circle-only event ${stamp}`;
  const paused = `Feed paused event ${stamp}`;
  await create(request, admin, { ...base, title: open, startsAt: "2027-07-06T17:00:00Z", endsAt: null });
  await create(request, admin, { ...base, title: circleOnly, visibility: "circle", circleId: 2, startsAt: "2027-07-07T17:00:00Z", endsAt: null });
  const p = await (await create(request, admin, { ...base, title: paused, startsAt: "2027-07-08T17:00:00Z", endsAt: null })).json();
  await manage(request, admin, { action: "pause", eventId: p.id });

  expect((await anon.post("/api/events/feed-token", { headers: asVisitor(), data: {} })).status()).toBe(401);
  const link = await (await request.post("/api/events/feed-token", { headers: json(theo), data: {} })).json();
  expect(link.webcal).toMatch(/^webcal:\/\/.+\/api\/events\/feed\/[a-f0-9]{64}\.ics$/);
  // Asking again gives the same link.
  expect((await (await request.post("/api/events/feed-token", { headers: json(theo), data: {} })).json()).url).toBe(link.url);

  const path = new URL(link.url).pathname;
  const feed = await anon.get(path); // signed out: the token is the key
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("text/calendar");
  const ics = await feed.text();
  expect(ics).toContain(`SUMMARY:${open}`);
  expect(ics).not.toContain(circleOnly); // Theo isn't in Knowledge Building
  expect(ics).not.toContain(paused);

  expect((await anon.get("/api/events/feed/" + "0".repeat(64) + ".ics")).status()).toBe(404);

  const fresh = await (await request.post("/api/events/feed-token", { headers: json(theo), data: { reset: true } })).json();
  expect(fresh.url).not.toBe(link.url);
  expect((await anon.get(path)).status()).toBe(404);
  expect((await anon.get(new URL(fresh.url).pathname)).status()).toBe(200);
  await anon.dispose();
});
