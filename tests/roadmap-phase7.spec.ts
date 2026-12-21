import "./sample-data";
import { expect, test } from "@playwright/test";
import { PODS_ENABLED } from "../src/lib/features";

// Roadmap Phase 7 (src/docs/ROADMAP.md): meeting notes made from events.
// Decisions: Q7.1 / Q4.8 (made when the meeting starts), Q7.2 (circle's template for the event type,
// event details on top), Q7.3 (any circle member edits, plus admins), Q7.4 (pod notes, Loose template,
// pod members and starter edit), 7.3 (visibility follows the event).
//
// Sample data (seed/0031_meeting_notes.sql): Knowledge Building (id 2) has event 534 (yesterday) that
// gets notes automatically; notes 1 (all stewards) and 2 (members only). Pod 1 has notes 3 and
// event 535 (started 2 hours ago). Alex (3) and Noah (103) are Knowledge Building members; Jonas
// (109) isn't. Noah is in pod 1; Alex isn't.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.8.${process.pid % 250}.${++visitor}` });
const CIRCLE = 2;

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const getPage = (request: any, cookie: string, path: string) => request.get(path, { headers: { cookie }, maxRedirects: 0 });
const stamp = Date.now();

let eventNotesId = 0;

test("7.1 / Q7.2: a circle meeting that started gets notes from the template, linked both ways", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const events = await (await getPage(request, admin, "/stewards/events")).text();
  const m = events.match(/id="event-534"[\s\S]*?href="\/stewards\/meetings\/(\d+)"/);
  expect(m, "event 534 links to its notes").toBeTruthy();
  eventNotesId = Number(m![1]);

  const notes = await (await getPage(request, admin, `/stewards/meetings/${eventNotesId}`)).text();
  expect(notes).toContain("Meeting details");
  expect(notes).toContain("Knowledge Building planning call");
  expect(notes).toContain('href="/stewards/events#event-534"');
  expect(notes).toContain("Insert decision");

  // Listed in the circle page's Meeting notes section and in the Commons Meeting Notes folder.
  const circle = await (await getPage(request, admin, "/stewards/circles/knowledge-building")).text();
  expect(circle).toContain(`data-notes-preview="${eventNotesId}"`);
  expect(circle).toContain("Knowledge Building check-in");

  // The follow-up reminder links to the notes (admin went to 534).
  const dash = await (await getPage(request, admin, "/stewards/dashboard")).text();
  expect(dash).toContain(`/stewards/meetings/${eventNotesId}`);
});

test("Q7.3: any circle member can edit; other stewards can only read notes for all stewards", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const page = await (await getPage(request, alex, `/stewards/meetings/${eventNotesId}`)).text();
  const base = page.match(/data-updated-at="([^"]+)"/)![1];
  const saved = await request.put("/api/meetings", {
    headers: json(alex),
    data: { id: eventNotesId, html: `<p>Alex was here ${stamp}</p><script>alert(1)</script>`, baseUpdatedAt: base },
  });
  expect(saved.status()).toBe(200);
  const after = await (await getPage(request, alex, `/stewards/meetings/${eventNotesId}`)).text();
  expect(after).toContain(`Alex was here ${stamp}`);
  expect(after).not.toContain("alert(1)");
  expect(after).toContain("Last edited by Alex");

  // Jonas isn't in the circle: can read the all-stewards notes, can't edit, can't open members-only notes.
  const jonas = await login(request, "jonas@demo.weall.local");
  const read = await getPage(request, jonas, `/stewards/meetings/${eventNotesId}`);
  expect(read.status()).toBe(200);
  const readText = await read.text();
  expect(readText).toContain(`Alex was here ${stamp}`);
  expect(readText).not.toContain("contenteditable");
  const denied = await request.put("/api/meetings", {
    headers: json(jonas),
    data: { id: eventNotesId, html: "<p>Jonas</p>", baseUpdatedAt: null },
  });
  expect(denied.status()).toBe(403);
  expect((await getPage(request, jonas, "/stewards/meetings/2")).status()).toBe(404);
  const circle = await (await getPage(request, jonas, "/stewards/circles/knowledge-building")).text();
  expect(circle).not.toContain('data-notes-preview="2"');
  expect(circle).not.toContain("+ Add notes");
});

test("7.4: two people writing at once don't overwrite each other", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const stale = await request.put("/api/meetings", {
    headers: json(noah),
    data: { id: eventNotesId, html: "<p>Noah's older copy</p>", baseUpdatedAt: "2000-01-01T00:00:00Z" },
  });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).conflict.body_html).toContain(`Alex was here ${stamp}`);
});

test("7.5: members add notes for a meeting that wasn't scheduled; others can't", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/meetings", {
    headers: json(alex),
    data: { action: "create", circleId: CIRCLE, title: `Hallway chat ${stamp}`, date: "2026-12-02", type: "external", visibility: "circle" },
  });
  expect(res.status()).toBe(200);
  const { id } = await res.json();
  const notes = await (await getPage(request, alex, `/stewards/meetings/${id}`)).text();
  expect(notes).toContain("Purpose of the meeting"); // External template
  expect(notes).toContain("Not a scheduled event");
  const circle = await (await getPage(request, alex, `/stewards/circles/knowledge-building?notes=${id}`)).text();
  expect(circle).toContain(`Hallway chat ${stamp}`);

  const jonas = await login(request, "jonas@demo.weall.local");
  const denied = await request.post("/api/meetings", {
    headers: json(jonas),
    data: { action: "create", circleId: CIRCLE, title: "Nope", date: "2026-12-02", type: "internal" },
  });
  expect(denied.status()).toBe(403);
  expect((await getPage(request, jonas, `/stewards/meetings/${id}`)).status()).toBe(404);
});

test("Q7.4: pod meetings get Loose notes kept with the pod; pod members edit", async ({ request }) => {
  test.skip(!PODS_ENABLED, "Pods are hidden for now");
  const noah = await login(request, "noah@demo.weall.local");
  const events = await (await getPage(request, noah, "/stewards/events")).text();
  const m = events.match(/id="event-535"[\s\S]*?href="\/stewards\/meetings\/(\d+)"/);
  expect(m, "pod event 535 links to its notes").toBeTruthy();
  const podNotes = Number(m![1]);
  const notes = await (await getPage(request, noah, `/stewards/meetings/${podNotes}`)).text();
  expect(notes).toContain("Ideas worth keeping"); // Loose template
  expect(notes).toContain("Pod: Doughnut economics reading group");
  expect(events).toContain(`href="/stewards/meetings/${podNotes}"`);

  const ok = await request.put("/api/meetings", {
    headers: json(noah),
    data: { id: 3, html: `<p>Noah's pod notes ${stamp}</p>`, baseUpdatedAt: null },
  });
  expect(ok.status()).toBe(200);

  const alex = await login(request, "alex@weallcanada.local");
  const denied = await request.put("/api/meetings", {
    headers: json(alex),
    data: { id: 3, html: "<p>Alex</p>", baseUpdatedAt: null },
  });
  expect(denied.status()).toBe(403);
  const addDenied = await request.post("/api/meetings", {
    headers: json(alex),
    data: { action: "create", podId: 1, title: "Nope", date: "2026-12-02", type: "loose" },
  });
  expect(addDenied.status()).toBe(403);
});
