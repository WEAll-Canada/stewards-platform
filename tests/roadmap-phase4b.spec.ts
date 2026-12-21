import "./sample-data";
import { expect, test } from "@playwright/test";
import { MEETING_TYPES, circleTemplates, plainTextToTemplateHtml, standardTemplate } from "../src/lib/meeting-notes";

// Roadmap Phase 4b (src/docs/ROADMAP.md): new-circle setup flow (4.3), meeting notes template
// (4.4), minimum to finish setup (4.5), admin "Add a circle" with a parent circle (4.6).
// Decisions: Q4.2 (minimum: name, Aims, Domain, a Leader, a parent circle), Q4.3 (a new circle's
// first Aims & Domain need the parent circle's approval; "Waiting for approval" until then),
// Q4.8–Q4.10 (templates per meeting type plus custom ones, kept in the Commons, shown on the
// circle page, saveable from the Meeting Notes page).
//
// Sample data: Knowledge Building (id 2) has Noah (103) as Leader and its own meeting notes
// internal template and a custom "Commons review session" template (seed/0025_circle_setup.sql).
// Theo (116) holds no role in Knowledge Building; Maya isn't in Theo's new circle.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.7.${process.pid % 250}.${++visitor}` });
const THEO = 116;
const KNOWLEDGE_BUILDING = 2;

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  const cookie = res.headers()["set-cookie"] ?? "";
  return cookie.split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });

let slug = "";
let circleId = 0;
const circleName = `Setup Flow Circle ${Date.now()}`;

test("4.4: every circle has Internal, External and Loose templates, then its custom ones", () => {
  expect(MEETING_TYPES.map((t) => t.kind)).toEqual(["internal", "external", "loose"]);
  const none = circleTemplates([]);
  expect(none.map((t) => t.label)).toEqual(["Internal meeting", "External meeting", "Loose meeting"]);
  expect(none.every((t) => t.usesStandard)).toBe(true);
  const mine = circleTemplates([
    { id: 7, kind: "external", name: "", body_html: "<p>Ours</p>", updated_by_name: "Theo", updated_at: "2026-12-18T00:00:00Z" },
    { id: 9, kind: "custom", name: "Retreat", body_html: "<p>Retreat</p>", updated_by_name: "Theo", updated_at: "2026-12-18T00:00:00Z" },
  ]);
  expect(mine.map((t) => t.label)).toEqual(["Internal meeting", "External meeting", "Loose meeting", "Retreat"]);
  expect(mine[1]).toMatchObject({ html: "<p>Ours</p>", usesStandard: false });
  expect(mine[0].html).toBe(standardTemplate("internal"));
  expect(plainTextToTemplateHtml("Check-in\n\nNotes <here>\nline two")).toBe("<p>Check-in</p><p>Notes &lt;here&gt;<br>line two</p>");
});

test("4.6: the Add a circle pop-up asks for name, parent circle and Leader; the parent is saved", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const page = await (await request.get("/stewards/circles", { headers: { cookie: admin } })).text();
  expect(page).toContain('name="parentId"');
  expect(page).toContain("Central Circle (default)");

  const created = await request.post("/api/circles/create", {
    headers: json(admin),
    data: { name: circleName, parentId: KNOWLEDGE_BUILDING, colorToken: "olive", leadUserIds: [THEO] },
  });
  expect(created.status()).toBe(200);
  ({ slug, id: circleId } = await created.json());

  const theo = await login(request, "theo@demo.weall.local");
  const circlePage = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: theo } })).text();
  expect(circlePage).toContain("Part of:");
  expect(circlePage).toContain("Knowledge Building");
  expect(circlePage).toContain("you are a Leader");
  expect(circlePage).toContain("hasn’t finished its setup yet");
});

test("4.3/4.5: setup steps in order; Finish stays off until Aims, Domain and a Leader are in", async ({ request }) => {
  const theo = await login(request, "theo@demo.weall.local");
  const html = await (await request.get(`/stewards/circles/${slug}/setup`, { headers: { cookie: theo } })).text();
  expect(html).toContain("Needed to finish setup");
  const order = ["step-welcome", "step-aims", "step-members", "step-elements", "step-details"].map((id) =>
    html.indexOf(`id="${id}"`),
  );
  expect(order.every((i) => i > 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(html).toMatch(/data-finish[^>]*disabled/);
  expect(html).toContain("Still needed: Purpose/Aim and Domain");

  // The server refuses too, whichever way it's asked.
  const refused = await request.post("/api/circles/setup", { headers: json(theo), data: { slug, action: "finish" } });
  expect(refused.status()).toBe(400);
  expect((await refused.json()).missing).toEqual(["Purpose/Aim and Domain"]);
  const sneaky = await request.post("/api/circles/update", {
    headers: json(theo),
    data: { slug, name: circleName, description: "", resourcesBlurb: "", status: "active", colorToken: "olive", setupCompleted: true },
  });
  expect(sneaky.status()).toBe(200);
  expect((await sneaky.json()).setupCompleted).toBe(false);
  const still = await (await request.get(`/stewards/circles/${slug}/setup`, { headers: { cookie: theo } })).text();
  expect(still).toMatch(/data-finish[^>]*disabled/);

  // Theo writes Aims and Domain. He holds no role in Knowledge Building, so they wait (Q4.3).
  const ad = await request.post("/api/circles/aims-domain", {
    headers: json(theo),
    data: { action: "propose", circleId, aims: "<p>Test the setup flow.</p>", domain: "<p>Setup pages.</p>" },
  });
  expect(ad.status()).toBe(200);
  expect((await ad.json()).status).toBe("pending");

  const ready = await (await request.get(`/stewards/circles/${slug}/setup`, { headers: { cookie: theo } })).text();
  expect(ready).not.toMatch(/data-finish[^>]*disabled/);
  const finished = await request.post("/api/circles/setup", { headers: json(theo), data: { slug, action: "finish" } });
  expect(finished.status()).toBe(200);
});

test("4.5: only the circle's named roles or an admin can finish setup", async ({ request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const res = await request.post("/api/circles/setup", { headers: json(maya), data: { slug, action: "finish" } });
  expect(res.status()).toBe(403);
});

test("Q4.3: the new circle shows “Waiting for approval” until the parent circle approves", async ({ request }) => {
  const theo = await login(request, "theo@demo.weall.local");
  const page = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: theo } })).text();
  expect(page).toContain("Waiting for approval");
  expect(page).not.toContain("hasn’t finished its setup yet");
  const list = await (await request.get("/stewards/circles", { headers: { cookie: theo } })).text();
  const card = list.slice(list.indexOf(`data-id="${circleId}"`), list.indexOf(`data-id="${circleId}"`) + 3000);
  expect(card).toContain("Waiting for approval");

  // Noah, Knowledge Building's Leader, approves.
  const noah = await login(request, "noah@demo.weall.local");
  const circlePage = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: noah } })).text();
  const versionId = Number(circlePage.match(/data-version-id="(\d+)"/)?.[1]);
  expect(versionId).toBeGreaterThan(0);
  const approved = await request.post("/api/circles/aims-domain", {
    headers: json(noah),
    data: { action: "approve", versionId },
  });
  expect(approved.status()).toBe(200);
  const after = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: theo } })).text();
  expect(after).not.toContain("Waiting for approval");
});

test("4.4: templates live in the Commons and show on the circle page; named roles change them", async ({ request }) => {
  const theo = await login(request, "theo@demo.weall.local");
  const templatesUrl = `/stewards/commons/templates/${slug}`;
  const call = (cookie: string, data: Record<string, unknown>) =>
    request.post("/api/circles/meeting-templates", { headers: json(cookie), data: { slug, ...data } });

  // Shown in the circle's Resources (Commons card) and in its Meeting notes section, not "Coming soon".
  const circlePage = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: theo } })).text();
  const notes = circlePage.slice(circlePage.indexOf('id="meeting-notes"'), circlePage.indexOf('id="meeting-notes"') + 2500);
  expect(notes).toContain("Internal meeting");
  expect(notes).toContain("Loose meeting");
  expect(notes).toContain("See or change the templates");
  // Q6.4: the templates card sits in the circle's Meeting Notes folder, on the circle page and in the Commons.
  const notesFolder = circlePage.match(/folder=(\d+)#resources"[^>]*>\s*Meeting Notes/);
  expect(notesFolder).toBeTruthy();
  const inFolder = await (await request.get(`/stewards/circles/${slug}?folder=${notesFolder![1]}`, { headers: { cookie: theo } })).text();
  expect(inFolder).toContain("data-templates-card");
  const commons = await (await request.get(`/stewards/commons?circle=${slug}&folder=${notesFolder![1]}`, { headers: { cookie: theo } })).text();
  expect(commons).toContain(templatesUrl);

  // Theo (the Leader) changes the External template; unsafe text is cleaned.
  const saved = await call(theo, { action: "save", kind: "external", html: '<h3>Partners</h3><p onclick="x()">Hi</p><script>alert(1)</script>' });
  expect(saved.status()).toBe(200);
  expect((await saved.json()).usesStandard).toBe(false);
  let page = await (await request.get(templatesUrl, { headers: { cookie: theo } })).text();
  expect(page).toContain("Partners");
  expect(page).not.toContain("alert(1)");
  expect(page).toContain("Use the standard text");

  // Saving the standard text unchanged goes back to standard.
  const reset = await call(theo, { action: "save", kind: "external", html: standardTemplate("external") });
  expect((await reset.json()).usesStandard).toBe(true);

  // Custom templates: add, refuse a clashing name, rename, remove.
  const made = await call(theo, { action: "create", name: "Retreat", html: "<h3>Where we are</h3>" });
  expect(made.status()).toBe(200);
  const customId = (await made.json()).id;
  expect((await call(theo, { action: "create", name: " retreat ", html: "<p>x</p>" })).status()).toBe(400);
  expect((await call(theo, { action: "create", name: "Internal meeting", html: "<p>x</p>" })).status()).toBe(400);
  expect((await call(theo, { action: "save", id: customId, name: "Annual retreat", html: "<p>Day one</p>" })).status()).toBe(200);
  page = await (await request.get(templatesUrl, { headers: { cookie: theo } })).text();
  expect(page).toContain("Annual retreat");
  const listed = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: theo } })).text();
  expect(listed).toContain(`#template-${customId}`);
  expect((await call(theo, { action: "remove", id: customId })).status()).toBe(200);
  expect((await call(theo, { action: "remove", id: customId })).status()).toBe(400);

  // Others can't change them, and non-members can't open them.
  const maya = await login(request, "maya@demo.weall.local");
  expect((await call(maya, { action: "save", kind: "internal", html: "<p>Not mine</p>" })).status()).toBe(403);
  expect((await request.get(templatesUrl, { headers: { cookie: maya } })).status()).toBe(404);

  // Sample data: Knowledge Building has its own internal template and a custom one.
  const admin = await login(request, "admin@weallcanada.local");
  const kb = await (await request.get("/stewards/commons/templates/knowledge-building", { headers: { cookie: admin } })).text();
  expect(kb).toContain("One word or sentence each.");
  expect(kb).toContain("Commons review session");
});

test("Q4.8: the circle's Meeting Notes in the Commons can be saved as a template", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const commons = await (await request.get("/stewards/commons?circle=knowledge-building", { headers: { cookie: admin } })).text();
  // Meeting Notes is a folder (Q6.4): notes are documents inside it.
  const folder = commons.match(/folder=(\d+)"[^>]*>\s*Meeting Notes/);
  expect(folder).toBeTruthy();
  const created = await request.post("/api/commons/resources", {
    headers: json(admin),
    data: {
      circleId: KNOWLEDGE_BUILDING,
      kind: "document",
      title: "Planning call notes",
      body: "Check-in\n\nWhat moved since last time",
      parentId: Number(folder![1]),
    },
  });
  expect(created.status()).toBe(200);
  const id = (await created.json()).id;
  const notesPage = await (await request.get(`/stewards/commons/${id}`, { headers: { cookie: admin } })).text();
  expect(notesPage).toContain("Save these notes as a template");
  expect(notesPage).toContain("/stewards/commons/templates/knowledge-building");

  // The page sends the plain text; it becomes the Loose meeting template.
  const saved = await request.post("/api/circles/meeting-templates", {
    headers: json(admin),
    data: { slug: "knowledge-building", action: "save", kind: "loose", text: "Check-in\n\nWhat moved since last time" },
  });
  expect(saved.status()).toBe(200);
  const page = await (await request.get("/stewards/commons/templates/knowledge-building", { headers: { cookie: admin } })).text();
  expect(page).toContain("<p>What moved since last time</p>");
});
