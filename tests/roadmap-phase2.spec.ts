import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 2 (src/docs/ROADMAP.md): named circle roles with terms, parent circles,
// Central Circle = all Leaders and Delegates.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.8.${process.pid % 250}.${++visitor}` });
const TOKEN = "test-token";
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });

async function login(request: any, email: string, password = "local-admin-pass") {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password, turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  return res.headers()["set-cookie"]?.split(";")[0] ?? "";
}

const ALEX = 3;
const MAYA = 100;
const THEO = 116;
const CIRCLE = "Phase Two Roles Circle";

test.describe.configure({ mode: "serial" });

let slug = "";
let circleId = 0;

test("2.1–2.3: roles, one holder each, several per person, terms and reminders, permissions", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const created = await request.post("/api/circles/create", {
    headers: json(admin),
    data: { name: CIRCLE, description: "", colorToken: "magenta", leadUserIds: [ALEX, MAYA] },
  });
  expect(created.status()).toBe(200);
  const made = await created.json();
  slug = made.slug;
  circleId = made.id;

  // The first steward chosen is Leader; the second joins as a plain Member.
  const alex = await login(request, "alex@weallcanada.local");
  const page = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: alex } })).text();
  expect(page).toContain("you are a Leader");

  const members = (body: Record<string, unknown>, cookie: string) =>
    request.post("/api/circles/members", { headers: json(cookie), data: { slug, ...body } });

  // A non-admin can't remove the circle's only named role.
  const lonely = await members({ action: "remove_role", userId: ALEX, role: "leader" }, alex);
  expect(lonely.status()).toBe(400);

  // The Leader gives Maya two roles (several roles per person), one with an ended term.
  expect((await members({ action: "assign_role", userId: MAYA, role: "secretary", termEndsOn: "2020-01-31" }, alex)).status()).toBe(200);
  expect((await members({ action: "assign_role", userId: MAYA, role: "facilitator", termEndsOn: "" }, alex)).status()).toBe(200);

  // Delegate, Facilitator and Secretary have one holder: Secretary is taken.
  expect((await members({ action: "add", userId: THEO }, alex)).status()).toBe(200);
  const taken = await members({ action: "assign_role", userId: THEO, role: "secretary" }, alex);
  expect(taken.status()).toBe(400);
  expect((await taken.json()).error).toContain("already the Secretary");
  // A circle can have several Leaders (2026-12-21), but nobody is Leader twice.
  expect((await members({ action: "assign_role", userId: THEO, role: "leader" }, admin)).status()).toBe(200);
  expect((await members({ action: "assign_role", userId: THEO, role: "leader" }, admin)).status()).toBe(400);
  expect((await members({ action: "remove_role", userId: THEO, role: "leader" }, admin)).status()).toBe(200);

  // Bad dates are refused.
  expect((await members({ action: "set_term", userId: MAYA, role: "facilitator", termEndsOn: "2027-02-31" }, alex)).status()).toBe(400);
  expect((await members({ action: "set_term", userId: MAYA, role: "facilitator", termEndsOn: "2030-06-30" }, alex)).status()).toBe(200);

  // Theo is a plain Member: he can't manage roles. Someone outside the circle can't either.
  const theo = await login(request, "theo@demo.weall.local");
  expect((await members({ action: "assign_role", userId: THEO, role: "delegate" }, theo)).status()).toBe(403);
  const elena = await login(request, "elena@demo.weall.local");
  expect((await members({ action: "add", userId: 102 }, elena)).status()).toBe(403);

  // Maya now holds named roles, so she can manage the circle (same powers for every named role).
  const maya = await login(request, "maya@demo.weall.local");
  const mayaEdit = await request.get(`/stewards/circles/${slug}/edit`, { headers: { cookie: maya }, maxRedirects: 0 });
  expect(mayaEdit.status()).toBe(200);

  // The circle page lists roles with terms; the ended term is flagged and a reminder shows.
  const view = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: alex } })).text();
  expect(view).toContain("Secretary");
  expect(view).toContain("term ended Jan 31, 2020");
  expect(view).toContain("until Jun 30, 2030");
  expect(view).toContain("Renew or change roles");
  // Plain members don't see the reminder.
  const theoView = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: theo } })).text();
  expect(theoView).not.toContain("Renew or change roles");

  // The dashboard reminds the circle's named roles and admins.
  const dash = await (await request.get("/stewards/dashboard", { headers: { cookie: alex } })).text();
  expect(dash).toContain("term as Secretary of");
  const adminDash = await (await request.get("/stewards/dashboard", { headers: { cookie: admin } })).text();
  expect(adminDash).toContain("term as Secretary of");

  // Every change is recorded in the activity log.
  const activity = await (await request.get("/stewards/admin/activity", { headers: { cookie: admin } })).text();
  expect(activity).toContain(`is now Secretary of ${CIRCLE}`);
});

test("2.5: Leaders and Delegates are Central Circle members automatically", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const alex = await login(request, "alex@weallcanada.local");
  const assign = await request.post("/api/circles/members", {
    headers: json(alex),
    data: { slug, action: "assign_role", userId: THEO, role: "delegate" },
  });
  expect(assign.status()).toBe(200);

  const central = await (await request.get("/stewards/circles/central", { headers: { cookie: admin } })).text();
  expect(central).toContain(`via ${CIRCLE} · Delegate`);

  // Theo isn't in Central Circle's own list, but he's a member there now.
  const theo = await login(request, "theo@demo.weall.local");
  const theoCentral = await (await request.get("/stewards/circles/central", { headers: { cookie: theo } })).text();
  expect(theoCentral).toContain("you are a Member");

  // Taking the Delegate role away removes him again.
  const remove = await request.post("/api/circles/members", {
    headers: json(alex),
    data: { slug, action: "remove_role", userId: THEO, role: "delegate" },
  });
  expect(remove.status()).toBe(200);
  const after = await (await request.get("/stewards/circles/central", { headers: { cookie: admin } })).text();
  expect(after).not.toContain(`via ${CIRCLE} · Delegate`);
});

test("2.4: admins set parent circles; loops are refused; others can't change them", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const alex = await login(request, "alex@weallcanada.local");
  const setParent = (circleSlug: string, parentId: number | null, cookie: string) =>
    request.post("/api/circles/members", {
      headers: json(cookie),
      data: { slug: circleSlug, action: "set_parent", parentId },
    });

  // With no parent set, a circle is part of Central Circle.
  const before = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: admin } })).text();
  expect(before).toMatch(/Subcircle of: <a href="\/stewards\/circles\/central"/);

  // Policy is circle 3 in the sample data.
  expect((await setParent(slug, 3, alex)).status()).toBe(403);
  expect((await setParent(slug, 3, admin)).status()).toBe(200);
  const child = await (await request.get(`/stewards/circles/${slug}`, { headers: { cookie: admin } })).text();
  expect(child).toMatch(/Subcircle of: <a href="\/stewards\/circles\/policy"/);
  const parent = await (await request.get("/stewards/circles/policy", { headers: { cookie: admin } })).text();
  expect(parent).toContain("Subcircles:"); // was "Sub-circles:" before 2026-12-21
  expect(parent).toContain(CIRCLE);

  // Policy can't become a sub-circle of its own sub-circle.
  const loop = await setParent("policy", circleId, admin);
  expect(loop.status()).toBe(400);
  expect((await loop.json()).error).toContain("can't be its parent");

  // Back to the default.
  expect((await setParent(slug, null, admin)).status()).toBe(200);
});

test("older 'make lead' request still works and makes them a Leader (several Leaders allowed)", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const res = await request.post("/api/circles/members", {
    headers: json(admin),
    data: { slug, action: "set_role", userId: THEO, role: "lead" },
  });
  expect(res.status()).toBe(200);
  const editor = await (await request.get(`/stewards/admin/circles?circle=${slug}`, { headers: { cookie: admin } })).text();
  expect(editor).toMatch(new RegExp(`data-user-id="${THEO}"[\\s\\S]*?data-role="leader"`));
  const theo = await login(request, "theo@demo.weall.local");
  const edit = await request.get(`/stewards/circles/${slug}/edit`, { headers: { cookie: theo }, maxRedirects: 0 });
  expect(edit.status()).toBe(200);
});

test("2.6: admin Circles area has a tab per circle and manages people, roles and settings", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const page = await request.get(`/stewards/admin/circles?circle=${slug}`, { headers: { cookie: admin } });
  expect(page.status()).toBe(200);
  const html = await page.text();
  expect(html).toContain('id="tab-circles"');
  expect(html).toContain('href="/stewards/admin/circles?circle=central"');
  expect(html).toContain('href="/stewards/admin/circles?circle=policy"');
  expect(html).toContain(`Add stewards to ${CIRCLE}`);
  expect(html).toMatch(/<option value="dormant"[^>]*>Inactive</);
  expect(html).toContain("Add role…");

  // The header Admin menu links to it.
  const dash = await (await request.get("/stewards/dashboard", { headers: { cookie: admin } })).text();
  expect(dash).toContain('href="/stewards/admin/circles"');

  // Admins can set a circle inactive and back; nobody else can use this switch.
  const setStatus = (status: string, cookie: string) =>
    request.post("/api/circles/members", { headers: json(cookie), data: { slug, action: "set_status", status } });
  expect((await setStatus("dormant", admin)).status()).toBe(200);
  const dormant = await (await request.get(`/stewards/admin/circles?circle=${slug}`, { headers: { cookie: admin } })).text();
  expect(dormant).toMatch(/<option value="dormant"[^>]*selected/);
  const alex = await login(request, "alex@weallcanada.local");
  expect((await setStatus("active", alex)).status()).toBe(403);
  expect((await setStatus("active", admin)).status()).toBe(200);

  // Adding someone with a role works from the admin tab (same server route).
  // Delegate is still free: the 'make lead' request above made Theo a Leader.
  const add = await request.post("/api/circles/members", {
    headers: json(admin),
    data: { slug, action: "add", userId: 112, role: "delegate", termEndsOn: "2028-01-31" },
  });
  expect(add.status()).toBe(200);
  const after = await (await request.get(`/stewards/admin/circles?circle=${slug}`, { headers: { cookie: admin } })).text();
  expect(after).toContain('value="2028-01-31"');

  // Non-admins can't open the admin Circles area.
  const blocked = await request.get("/stewards/admin/circles", { headers: { cookie: alex }, maxRedirects: 0 });
  expect(blocked.status()).toBe(302);
});

test("2.7: People page only sets Admin, keeps older roles, and email access follows circle roles", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const people = await (await request.get("/stewards/admin/people?q=hana", { headers: { cookie: admin } })).text();
  expect(people).toContain("data-admin-toggle");
  expect(people).not.toContain('data-role="circle_lead"');
  expect(people).not.toContain('data-role="steward"');
  // Hana (112) became Delegate of the test circle above; her circle roles show read-only.
  expect(people).toContain(`Delegate of ${CIRCLE}`);

  // Turning Admin on and off leaves her other site roles alone.
  const toggle = (isAdmin: boolean) =>
    request.post("/api/admin/people", { headers: json(admin), data: { userId: 112, isAdmin } });
  expect((await toggle(true)).status()).toBe(200);
  expect((await toggle(false)).status()).toBe(200);
  // An admin can't remove their own admin role.
  const self = await request.post("/api/admin/people", { headers: json(admin), data: { userId: 1, isAdmin: false } });
  expect(self.status()).toBe(400);

  // Email: someone with a named role can open the inbox; a plain member can't.
  const hana = await login(request, "hana@demo.weall.local");
  const hanaInbox = await request.get("/stewards/email?tab=inbox", { headers: { cookie: hana }, maxRedirects: 0 });
  expect(hanaInbox.status()).toBe(200);
  // Diego (113) holds no circle role in the sample data or any other check. (Elena was used
  // before, but the pod test makes her a Leader, so the result depended on test order.)
  const diego = await login(request, "diego@demo.weall.local");
  const diegoInbox = await request.get("/stewards/email?tab=inbox", { headers: { cookie: diego }, maxRedirects: 0 });
  expect(diegoInbox.status()).not.toBe(200);
  const threads = await request.post("/api/email/threads", { headers: json(diego), data: {} });
  expect(threads.status()).toBe(403);
});
