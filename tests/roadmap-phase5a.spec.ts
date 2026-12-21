import "./sample-data";
import { expect, test } from "@playwright/test";
import { googleCalendarUrl, isEventAudience, isEventSubLabel, isEventType } from "../src/lib/events";

// Roadmap Phase 5a (src/docs/ROADMAP.md): event types and labels (5.1, Q5.1), required audience
// (5.2), steward-submitted events with approvals (5.3, Q5.2), Add to Google Calendar and a
// one-event .ics (5.6), filters (5.8) and RSVP from the dashboard (5.9).
//
// Sample data (seed/0026_event_types_approvals.sql): Maya (100) is a plain member of Knowledge
// Building (2) and submitted event 501 (waiting) and 502 (declined). Rina (106) holds roles in
// Policy (3) only. Theo (116) is in neither circle.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.8.${process.pid % 250}.${++visitor}` });
const KNOWLEDGE_BUILDING = 2;
const POLICY = 3;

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

const base = {
  description: "Test event",
  startsAt: "2027-03-10T17:00:00Z",
  endsAt: "2027-03-10T18:00:00Z",
  location: "Online",
};

test("5.1/5.6: type, label and audience values; the Google Calendar link is pre-filled", () => {
  expect(isEventType("loose")).toBe(true);
  expect(isEventType("party")).toBe(false);
  expect(isEventSubLabel("")).toBe(true);
  expect(isEventSubLabel("tea_chat")).toBe(true);
  expect(isEventSubLabel("rave")).toBe(false);
  expect(isEventAudience("circle")).toBe(true);
  expect(isEventAudience("everyone")).toBe(false);

  const url = new URL(
    googleCalendarUrl({ title: "Tea & chat", description: "Hi", location: "Online", starts_at: "2027-01-12T18:00:00Z", ends_at: null }),
  );
  expect(url.hostname).toBe("calendar.google.com");
  expect(url.searchParams.get("text")).toBe("Tea & chat");
  // No end time: one hour long.
  expect(url.searchParams.get("dates")).toBe("20270112T180000Z/20270112T190000Z");
});

test("5.1/5.2: an event needs a type and an audience", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const noType = await request.post("/api/events", {
    headers: json(admin),
    data: { ...base, title: "No type", visibility: "stewards" },
  });
  expect(noType.status()).toBe(400);
  expect((await noType.json()).error).toContain("type");

  const noAudience = await request.post("/api/events", {
    headers: json(admin),
    data: { ...base, title: "No audience", eventType: "internal" },
  });
  expect(noAudience.status()).toBe(400);
  expect((await noAudience.json()).error).toContain("who can see");
});

test("5.3: a plain member's event waits for approval and stays hidden from others", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const title = `Maya tea chat ${Date.now()}`;
  const res = await request.post("/api/events", {
    headers: json(maya),
    data: { ...base, title, visibility: "stewards", eventType: "loose", subLabel: "tea_chat", circleId: KNOWLEDGE_BUILDING },
  });
  expect(res.status()).toBe(201);
  const created = await res.json();
  expect(created.status).toBe("pending");

  // Maya sees it under "Your submitted events"; Theo doesn't see it at all.
  const mayaPage = await page(request, maya, "/stewards/events");
  expect(mayaPage).toContain("Your submitted events");
  expect(mayaPage).toContain(title);
  const theo = await login(request, "theo@demo.weall.local");
  expect(await page(request, theo, "/stewards/events")).not.toContain(title);

  // Nobody can RSVP to a waiting event.
  const rsvp = await request.post("/api/events/rsvp", { headers: json(theo), data: { eventId: created.id, status: "going" } });
  expect(rsvp.status()).toBe(404);

  // Rina holds roles in Policy, not Knowledge Building: she can't approve it.
  const rina = await login(request, "rina@demo.weall.local");
  const denied = await request.post("/api/events/review", {
    headers: json(rina),
    data: { eventId: created.id, decision: "approved" },
  });
  expect(denied.status()).toBe(403);
  // Maya can't approve her own.
  const self = await request.post("/api/events/review", {
    headers: json(maya),
    data: { eventId: created.id, decision: "approved" },
  });
  expect(self.status()).toBe(403);

  // The admin sees it in the queue and on the Dashboard, and approves it.
  const admin = await login(request, "admin@weallcanada.local");
  const adminEvents = await page(request, admin, "/stewards/events");
  expect(adminEvents).toContain("Waiting for your approval");
  expect(adminEvents).toContain(title);
  expect(await page(request, admin, "/stewards/dashboard")).toContain("data-event-approvals");

  const ok = await request.post("/api/events/review", {
    headers: json(admin),
    data: { eventId: created.id, decision: "approved" },
  });
  expect(ok.status()).toBe(200);
  const again = await request.post("/api/events/review", {
    headers: json(admin),
    data: { eventId: created.id, decision: "declined" },
  });
  expect(again.status()).toBe(409);

  // Now everyone sees it, with its type, label and calendar links, and can RSVP.
  const theoPage = await page(request, theo, "/stewards/events");
  expect(theoPage).toContain(title);
  expect(theoPage).toContain("Loose meeting");
  expect(theoPage).toContain("Tea chat");
  expect(theoPage).toContain("Add to Google Calendar");
  expect(theoPage).toContain(`/api/events/calendar?id=${created.id}`);
  const rsvpOk = await request.post("/api/events/rsvp", { headers: json(theo), data: { eventId: created.id, status: "going" } });
  expect(rsvpOk.status()).toBe(200);

  const ics = await request.get(`/api/events/calendar?id=${created.id}`, { headers: { cookie: theo } });
  expect(ics.status()).toBe(200);
  const body = await ics.text();
  expect(body).toContain(`SUMMARY:${title}`);
  expect(body.match(/BEGIN:VEVENT/g)?.length).toBe(1);
});

test("5.3: a circle's own roles get their events approved straight away; members only add to their circles", async ({
  request,
}) => {
  const rina = await login(request, "rina@demo.weall.local");
  const res = await request.post("/api/events", {
    headers: json(rina),
    data: { ...base, title: `Policy session ${Date.now()}`, visibility: "circle", eventType: "internal", circleId: POLICY },
  });
  expect(res.status()).toBe(201);
  expect((await res.json()).status).toBe("approved");

  // Maya isn't in Policy.
  const maya = await login(request, "maya@demo.weall.local");
  const notMine = await request.post("/api/events", {
    headers: json(maya),
    data: { ...base, title: "Not my circle", visibility: "stewards", eventType: "internal", circleId: POLICY },
  });
  expect(notMine.status()).toBe(403);

  // Circle-members-only needs a circle.
  const noCircle = await request.post("/api/events", {
    headers: json(maya),
    data: { ...base, title: "Members of what?", visibility: "circle", eventType: "internal" },
  });
  expect(noCircle.status()).toBe(400);
});

test("5.8/5.9: the events page has filters; the dashboard has a quick RSVP button", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const events = await page(request, maya, "/stewards/events");
  expect(events).toContain("data-event-filters");
  expect(events).toContain("Only my RSVPs");
  expect(events).toContain('data-type="loose"');
  const dash = await page(request, maya, "/stewards/dashboard");
  expect(dash).toContain("data-rsvp-quick");
});
