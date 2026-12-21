import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 8b (src/docs/ROADMAP.md): polls in meeting notes (8.5) and cross-circle topics (8.6).
// Decisions: Q8.3 (single / multiple / free text; anonymous or named), Q8.4 (message + bell + email),
// Q8.6 (members poll their circle; named roles and admins can ask anyone), Q8.7 (shared topics arrive
// as suggestions "From <circle>"), Q8.8 (results for notes readers, and for people asked once answered).
//
// Sample data (seed/0033_polls_shared_topics.sql): poll 1 on notes 1 (Knowledge Building, all
// stewards can read), single choice, named, asked of the circle; poll 2 on notes 2 (circle only),
// free text, anonymous, asked of Jonas (109, not in the circle), Amara (104) and Alex (3).
// Agenda item 900 on Knowledge Building came from Policy (circle 3).

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.8.${process.pid % 250}.${++visitor}` });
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
const post = (request: any, cookie: string, path: string, data: Record<string, unknown>) =>
  request.post(path, { headers: json(cookie), data });
const stamp = Date.now();

test("8.5: meeting notes show their polls with live results; the poll page shows named answers", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const notes = await (await getPage(request, noah, "/stewards/meetings/1")).text();
  expect(notes).toContain('id="polls"');
  expect(notes).toContain("data-open-poll");
  expect(notes).toContain("Which week works for the spring learning series kick-off?");
  expect(notes).toContain("3 of");
  expect(notes).toMatch(/First week of March[\s\S]*?2 \(67%\)/);

  const live = await (await getPage(request, noah, "/api/polls?noteId=1")).json();
  const p1 = live.polls.find((p: any) => p.id === 1);
  expect(p1.results.responders).toBe(3);
  expect(p1.results.options[0].names).toEqual(expect.arrayContaining(["Amara Okonkwo", "Maya Chen"]));

  const page = await (await getPage(request, noah, "/stewards/polls/1")).text();
  expect(page).toContain("Named: everyone sees who answered what");
  expect(page).toContain("Leo Tremblay");
});

test("Q8.8: someone asked who can't read the notes sees results only after answering, without names", async ({ request }) => {
  const jonas = await login(request, "jonas@demo.weall.local");
  expect((await getPage(request, jonas, "/stewards/meetings/2")).status()).toBe(404);

  const before = await (await getPage(request, jonas, "/stewards/polls/2")).text();
  expect(before).toContain("data-poll-answer");
  expect(before).toContain("data-poll-results-hidden");
  expect(before).not.toContain("Keep it shorter");
  expect((await (await getPage(request, jonas, "/api/polls?id=2")).json()).results).toBeNull();

  const res = await post(request, jonas, "/api/polls", { action: "answer", id: 2, text: `More time for feedback ${stamp}` });
  expect(res.status()).toBe(200);
  const after = await (await getPage(request, jonas, "/stewards/polls/2")).text();
  expect(after).toContain("Keep it shorter");
  expect(after).toContain(`More time for feedback ${stamp}`);
  expect(after).toContain("Anonymous: names aren’t shown");
  const answers = after.slice(after.indexOf('id="poll-results-heading"'));
  expect(answers).not.toContain("Amara Okonkwo");
  expect(answers).not.toContain("Jonas Berg");

  // Not asked in poll 1: can read those notes' results, but can't answer.
  const notAsked = await post(request, jonas, "/api/polls", { action: "answer", id: 1, optionIds: [1] });
  expect(notAsked.status()).toBe(403);
});

test("Q8.3: answers are checked against the poll, can be changed, and stop when it's closed", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  expect((await post(request, alex, "/api/polls", { action: "answer", id: 1, optionIds: [1, 2] })).status()).toBe(400);
  expect((await post(request, alex, "/api/polls", { action: "answer", id: 1, optionIds: [999] })).status()).toBe(400);
  expect((await post(request, alex, "/api/polls", { action: "answer", id: 1, optionIds: [3] })).status()).toBe(200);
  const changed = await post(request, alex, "/api/polls", { action: "answer", id: 1, optionIds: [2] });
  const results = (await changed.json()).results;
  expect(results.responders).toBe(4);
  expect(results.options.find((o: any) => o.id === 3).count).toBe(0);

  // Alex didn't add it and holds no named role: can't close it. Noah (Leader) can.
  expect((await post(request, alex, "/api/polls", { action: "close", id: 1 })).status()).toBe(403);
  const noah = await login(request, "noah@demo.weall.local");
  expect((await post(request, noah, "/api/polls", { action: "close", id: 1 })).status()).toBe(200);
  expect((await post(request, alex, "/api/polls", { action: "answer", id: 1, optionIds: [1] })).status()).toBe(409);
  expect(await (await getPage(request, alex, "/stewards/polls/1")).text()).toContain("data-poll-closed");
  expect((await post(request, noah, "/api/polls", { action: "reopen", id: 1 })).status()).toBe(200);
});

test("Q8.6: members poll their circle; only named roles and admins ask anyone else; outsiders can't add", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const base = { action: "create", meetingNoteId: 1, kind: "single", options: ["Yes", "No"] };
  const own = await post(request, alex, "/api/polls", { ...base, question: `Member poll ${stamp}`, audience: "members" });
  expect(own.status()).toBe(200);
  expect((await own.json()).recipients).toBeGreaterThan(2);
  const wide = await post(request, alex, "/api/polls", { ...base, question: `Too wide ${stamp}`, audience: "stewards" });
  expect(wide.status()).toBe(403);
  // At least two choices.
  expect((await post(request, alex, "/api/polls", { ...base, options: ["Only one"], question: "x", audience: "members" })).status()).toBe(400);

  const jonas = await login(request, "jonas@demo.weall.local");
  const outsider = await post(request, jonas, "/api/polls", { ...base, question: `Outsider ${stamp}`, audience: "members" });
  expect(outsider.status()).toBe(403);
});

test("Q8.4: a named role asks a picked steward, who gets a notice and a message linking to the poll", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const question = `Can you review the glossary ${stamp}?`;
  const res = await post(request, noah, "/api/polls", {
    action: "create",
    meetingNoteId: 1,
    question,
    kind: "multiple",
    options: ["This week", "Next week", "Not this month"],
    anonymous: false,
    audience: "people",
    peopleIds: [109],
  });
  expect(res.status()).toBe(200);
  const created = await res.json();
  expect(created.recipients).toBe(1);
  expect(created.email).toBe("simulated");

  const jonas = await login(request, "jonas@demo.weall.local");
  const dash = await (await getPage(request, jonas, "/stewards/dashboard")).text();
  expect(dash).toContain(`asks for your input (Knowledge Building): ${question}`);
  expect(dash).toContain(`/stewards/polls/${created.id}`);
  const messages = await (await getPage(request, jonas, "/stewards/messages")).text();
  expect(messages).toContain(`Knowledge Building poll: ${question}`);

  // Multiple choice: two answers at once is fine.
  expect((await post(request, jonas, "/api/polls", { action: "answer", id: created.id, optionIds: [] })).status()).toBe(400);
  const page = await (await getPage(request, jonas, `/stewards/polls/${created.id}`)).text();
  const ids = [...page.matchAll(/name="option" value="(\d+)"/g)].map((m) => Number(m[1]));
  expect(ids.length).toBe(3);
  expect((await post(request, jonas, "/api/polls", { action: "answer", id: created.id, optionIds: ids.slice(0, 2) })).status()).toBe(200);

  // A second poll to the same person reuses the same conversation.
  await post(request, noah, "/api/polls", {
    action: "create", meetingNoteId: 1, question: `Follow-up ${stamp}`, kind: "text", audience: "people", peopleIds: [109],
  });
  const again = await (await getPage(request, jonas, "/stewards/messages")).text();
  expect(again.match(/<strong[^>]*>Noah Berger<\/strong>/g) ?? []).toHaveLength(1);
});

test("8.6 / Q8.7: topics from another circle arrive as suggestions marked 'From <circle>'", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const agenda = await (await getPage(request, noah, `/stewards/circles/${SLUG}/agenda`)).text();
  expect(agenda).toMatch(/id="agenda-900"[\s\S]*?From <a href="\/stewards\/circles\/policy">Policy<\/a>/);
  expect(agenda).toMatch(/id="agenda-900"[\s\S]*?data-agenda-action="approve"/);

  // The notes' "Add to agenda" offers other circles to named roles.
  const notes = await (await getPage(request, noah, "/stewards/meetings/1")).text();
  expect(notes).toContain("Also suggest for other circles’ agendas");

  const title = `Joint workshop on data commons ${stamp}`;
  const res = await post(request, noah, "/api/circles/agenda", {
    action: "add", circleId: 2, meetingNoteId: 1, title, details: "", important: true, urgent: false, alsoCircleIds: [3],
  });
  expect(res.status()).toBe(200);
  const out = await res.json();
  expect(out.shared).toHaveLength(1);

  const rina = await login(request, "rina@demo.weall.local");
  const policy = await (await getPage(request, rina, "/stewards/circles/policy/agenda")).text();
  expect(policy).toContain(title);
  expect(policy).toMatch(new RegExp(`id="agenda-${out.shared[0]}"[\\s\\S]*?From <a href="/stewards/circles/knowledge-building">Knowledge Building</a>`));
  expect(policy).toContain("Waiting for approval");
  const dash = await (await getPage(request, rina, "/stewards/dashboard")).text();
  expect(dash).toContain(`Knowledge Building suggests a topic for your agenda: ${title}`);

  // The meeting notes list it as going to Policy's agenda.
  const after = await (await getPage(request, noah, "/stewards/meetings/1")).text();
  expect(after).toContain("for Policy’s agenda");

  // Plain members can't send topics to other circles.
  const alex = await login(request, "alex@weallcanada.local");
  const denied = await post(request, alex, "/api/circles/agenda", {
    action: "add", circleId: 2, meetingNoteId: 1, title: `Nope ${stamp}`, alsoCircleIds: [3],
  });
  expect(denied.status()).toBe(403);
});
