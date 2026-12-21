import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 8a (src/docs/ROADMAP.md): Agenda, Decision log, Insert decision, revisit reminders.
// Decisions: Q8.1 (any named role or an admin approves members' agenda suggestions), Q8.2 (a decision
// due for revisiting goes back on the Agenda and the named roles get a notice), Q0.2/Q0.3 (named roles
// insert decisions; the Secretary is the scribe).
//
// Sample data (seed/0032_agenda_decisions.sql): Knowledge Building (circle 2). Noah (103) is its
// Leader; Alex (3) a plain member; Jonas (109) not a member. Agenda items 1–4 open, 5 a suggestion
// from Alex, 6 decided by decision 102. Decision 101 came from meeting notes 1. Decision 103's revisit
// date has passed.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.9.${process.pid % 250}.${++visitor}` });
const CIRCLE = 2;
const SLUG = "knowledge-building";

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

test("8.1 / 8.2: the Agenda is sorted by priority and the Decision log links back to it", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const agenda = await (await getPage(request, admin, `/stewards/circles/${SLUG}/agenda`)).text();
  // Urgent + important first, then important, then urgent, then neither.
  const order = ["Funding application", "Plan the spring learning series", "Reply to the university", "Rename the shared drive"].map(
    (t) => agenda.indexOf(t),
  );
  expect(order.every((i) => i > 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(agenda).toContain("Urgent and important");
  // Decided item 6 jumps to its exact decision; decision 102 jumps back.
  expect(agenda).toMatch(/id="agenda-6"[\s\S]*?href="\/stewards\/circles\/knowledge-building\/decisions#decision-102"/);
  const log = await (await getPage(request, admin, `/stewards/circles/${SLUG}/decisions`)).text();
  expect(log).toMatch(/id="decision-102"[\s\S]*?href="\/stewards\/circles\/knowledge-building\/agenda#agenda-6"/);
  // Decision 101 links to the meeting it was made in, with its revisit date.
  expect(log).toMatch(/id="decision-101"[\s\S]*?href="\/stewards\/meetings\/1"[\s\S]*?6 months · \d{4}-\d{2}-\d{2}/);

  // The circle page shows the top of the Agenda and the latest decisions (no more "Coming soon").
  const circle = await (await getPage(request, admin, `/stewards/circles/${SLUG}`)).text();
  expect(circle).toContain("data-agenda-mini");
  expect(circle).toContain(`/stewards/circles/${SLUG}/agenda#agenda-1`);
  expect(circle).not.toContain("Coming soon: the circle’s agenda");

  // The standard Agenda document in the Commons opens the live Agenda.
  const commons = await (await getPage(request, admin, `/stewards/commons?circle=${SLUG}`)).text();
  const agendaDoc = commons.match(/href="\/stewards\/commons\/(\d+)"[^>]*>[\s\S]{0,400}?Agenda</);
  if (agendaDoc) {
    const res = await getPage(request, admin, `/stewards/commons/${agendaDoc[1]}`);
    expect(res.status()).toBe(302);
    expect(res.headers().location).toBe(`/stewards/circles/${SLUG}/agenda`);
  }
});

test("8.4 / Q8.2: a decision due for revisiting is back on the Agenda and the named roles were told", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const agenda = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(agenda).toContain("Revisit: Monthly knowledge share on the first Thursday");
  expect(agenda).toContain(`/stewards/circles/${SLUG}/decisions#decision-103`);
  // Only once, however many pages load.
  await getPage(request, noah, `/stewards/circles/${SLUG}`);
  const again = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(again.split("<strong>Revisit: Monthly knowledge share").length - 1).toBe(1);
  // Noah (a named role) got the notice. Checked in the database, because other tests running at the
  // same time can push it out of the bell's 8 newest (forum posts notify circle members).
  await getPage(request, noah, "/stewards/dashboard");
  const res = await request.get("/api/notifications?q=" + encodeURIComponent("Time to revisit a decision: Monthly knowledge share"), {
    headers: { cookie: noah },
  });
  expect(res.status()).toBe(200);
  expect((await res.json()).notifications).toHaveLength(1);
});

let suggestionId = 0;

test("Q8.1: plain members suggest; a named role approves; non-members can't add", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/circles/agenda", {
    headers: json(alex),
    data: { action: "add", circleId: CIRCLE, title: `Alex topic ${stamp}`, details: "Please discuss", important: true, urgent: true },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("suggested");
  suggestionId = body.id;

  // Alex can't approve it (or anything else).
  const self = await request.post("/api/circles/agenda", { headers: json(alex), data: { action: "approve", id: suggestionId } });
  expect(self.status()).toBe(403);

  // Jonas isn't in the circle: can't add, and doesn't see suggestions.
  const jonas = await login(request, "jonas@demo.weall.local");
  const denied = await request.post("/api/circles/agenda", {
    headers: json(jonas),
    data: { action: "add", circleId: CIRCLE, title: "Jonas topic" },
  });
  expect(denied.status()).toBe(403);
  const jonasView = await (await getPage(request, jonas, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(jonasView).not.toContain(`Alex topic ${stamp}`);
  expect(jonasView).toContain("Funding application");

  // Noah (Leader) was told, and approves it.
  const noah = await login(request, "noah@demo.weall.local");
  expect(await (await getPage(request, noah, "/stewards/dashboard")).text()).toContain(`Alex topic ${stamp}`);
  const ok = await request.post("/api/circles/agenda", { headers: json(noah), data: { action: "approve", id: suggestionId } });
  expect(ok.status()).toBe(200);
  const twice = await request.post("/api/circles/agenda", { headers: json(noah), data: { action: "decline", id: suggestionId } });
  expect(twice.status()).toBe(409);
  const agenda = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(agenda).toMatch(new RegExp(`agenda-quadrant--do[\\s\\S]*?Alex topic ${stamp}`));
  expect(await (await getPage(request, alex, "/stewards/dashboard")).text()).toContain("now on the agenda");

  // A named role adds straight to the agenda.
  const direct = await request.post("/api/circles/agenda", {
    headers: json(noah),
    data: { action: "add", circleId: CIRCLE, title: `Noah topic ${stamp}` },
  });
  expect((await direct.json()).status).toBe("open");
});

test("8.3: named roles insert decisions from meeting notes; the agenda item is marked decided and both link", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const notAllowed = await request.post("/api/circles/decisions", {
    headers: json(alex),
    data: { circleId: CIRCLE, title: "Alex decides", revisit: "na" },
  });
  expect(notAllowed.status()).toBe(403);
  // Alex sees "Suggest for agenda" in the notes, but no Insert decision.
  const alexNotes = await (await getPage(request, alex, "/stewards/meetings/1")).text();
  expect(alexNotes).toContain("Suggest for agenda");
  expect(alexNotes).not.toContain("data-insert-decision");

  const noah = await login(request, "noah@demo.weall.local");
  const noahNotes = await (await getPage(request, noah, "/stewards/meetings/1")).text();
  expect(noahNotes).toContain("data-insert-decision");
  const res = await request.post("/api/circles/decisions", {
    headers: json(noah),
    data: {
      circleId: CIRCLE,
      title: `We go with Alex topic ${stamp}`,
      detail: "Consent reached.",
      decidedAt: "2026-01-31",
      revisit: "1m",
      meetingNoteId: 1,
      agendaItemId: suggestionId,
    },
  });
  expect(res.status()).toBe(200);
  const { id, href } = await res.json();
  expect(href).toBe(`/stewards/circles/${SLUG}/decisions#decision-${id}`);

  const log = await (await getPage(request, noah, `/stewards/circles/${SLUG}/decisions`)).text();
  // 1 month after Jan 31 is the last day of February.
  expect(log).toMatch(new RegExp(`id="decision-${id}"[\\s\\S]*?1 month · 2026-02-28[\\s\\S]*?agenda#agenda-${suggestionId}`));
  const agenda = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(agenda).toMatch(new RegExp(`id="agenda-${suggestionId}"[\\s\\S]*?decisions#decision-${id}`));
  // The meeting notes list it under "From this meeting".
  const notes = await (await getPage(request, noah, "/stewards/meetings/1")).text();
  expect(notes).toMatch(new RegExp(`From this meeting[\\s\\S]*?decisions#decision-${id}`));

  // A decided item can't be decided again; notes from another circle are refused.
  const again = await request.post("/api/circles/decisions", {
    headers: json(noah),
    data: { circleId: CIRCLE, title: "Again", revisit: "na", agendaItemId: suggestionId },
  });
  expect(again.status()).toBe(409);
  const badRevisit = await request.post("/api/circles/decisions", {
    headers: json(noah),
    data: { circleId: CIRCLE, title: "Bad", revisit: "2w" },
  });
  expect(badRevisit.status()).toBe(400);
});

test("8.1: items added from meeting notes are linked to them; named roles take items off and put them back", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const res = await request.post("/api/circles/agenda", {
    headers: json(alex),
    data: { action: "add", circleId: CIRCLE, title: `From the notes ${stamp}`, meetingNoteId: 1 },
  });
  expect(res.status()).toBe(200);
  const { id } = await res.json();
  const notes = await (await getPage(request, alex, "/stewards/meetings/1")).text();
  expect(notes).toMatch(new RegExp(`Added to the agenda[\\s\\S]*?agenda#agenda-${id}[\\s\\S]*?Waiting for approval`));

  const noah = await login(request, "noah@demo.weall.local");
  await request.post("/api/circles/agenda", { headers: json(noah), data: { action: "approve", id } });
  const close = await request.post("/api/circles/agenda", { headers: json(noah), data: { action: "close", id } });
  expect(close.status()).toBe(200);
  const closed = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(closed).toMatch(new RegExp(`Taken off the agenda[\\s\\S]*?From the notes ${stamp}`));
  const reopen = await request.post("/api/circles/agenda", { headers: json(noah), data: { action: "reopen", id } });
  expect(reopen.status()).toBe(200);
  const edit = await request.post("/api/circles/agenda", {
    headers: json(noah),
    data: { action: "edit", id, title: `Renamed ${stamp}`, details: "", important: false, urgent: true },
  });
  expect(edit.status()).toBe(200);
  const after = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(after).toMatch(new RegExp(`agenda-quadrant--quick[\\s\\S]*?Renamed ${stamp}`));
  // Alex can't take items off.
  const denied = await request.post("/api/circles/agenda", { headers: json(alex), data: { action: "close", id } });
  expect(denied.status()).toBe(403);
});
