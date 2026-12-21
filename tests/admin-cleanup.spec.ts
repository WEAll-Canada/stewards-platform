import "./sample-data";
import { expect, test } from "@playwright/test";

// Admin clean-up (2026-12-21): Approvals header, circle tab order and arrow keys, settings at the
// bottom, several Leaders, compact People table with photos, and admin "Edit profile" + Activity.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.21.${process.pid % 250}.${++visitor}` });
const TOKEN = "test-token";
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });

async function login(request: any, email: string) {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  return res.headers()["set-cookie"]?.split(";")[0] ?? "";
}

const ALEX = 3;
const MAYA = 100;

test.describe.configure({ mode: "serial" });

test("Approvals has no subheading or Open email link", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const html = await (await request.get("/stewards/admin", { headers: { cookie: admin } })).text();
  expect(html).not.toContain("Approve steward applications, circle join requests");
  expect(html).not.toContain("Open email");
});

test("admin Circles: inactive circles come last and settings sit below the members", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const made = await request.post("/api/circles/create", {
    headers: json(admin),
    data: { name: "Aaa Sleepy Circle", description: "", colorToken: "slate", leadUserIds: [ALEX] },
  });
  expect(made.status()).toBe(200);
  const { slug } = await made.json();
  expect(
    (await request.post("/api/circles/members", { headers: json(admin), data: { slug, action: "set_status", status: "dormant" } })).status(),
  ).toBe(200);

  const html = await (await request.get(`/stewards/admin/circles?circle=${slug}`, { headers: { cookie: admin } })).text();
  const tabs = [...html.matchAll(/<a[^>]*href="\/stewards\/admin\/circles\?circle=([^"]+)"[^>]*role="tab"[^>]*>/g)].map((m) => ({
    slug: m[1],
    inactive: /is-dormant/.test(m[0]),
  }));
  // "Aaa…" is alphabetically first, but it's inactive, so it sits with the inactive circles at the end.
  const firstInactive = tabs.findIndex((t) => t.inactive);
  expect(firstInactive).toBeGreaterThan(0);
  expect(tabs.slice(firstInactive).every((t) => t.inactive)).toBe(true);
  expect(tabs.slice(firstInactive).map((t) => t.slug)).toContain(slug);
  // Settings come after the member list.
  expect(html.indexOf("data-settings")).toBeGreaterThan(html.indexOf("member-manage"));
  expect(html).not.toContain("Save settings");
});

test("Bug fix: left/right arrow keys move between circle tabs without clicking a tab first", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "admin@weallcanada.local", password: "local-admin-pass", turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  await page.goto("/stewards/admin/circles");
  const tabs = page.locator("[data-circle-tabs] .tabs__tab");
  const second = await tabs.nth(1).getAttribute("href");
  await page.locator("h1").click();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(new RegExp(`${second!.replace(/[?]/g, "\\?")}$`));
  // Wait for the new page's script before pressing again, or the key press is lost.
  await page.waitForLoadState("load");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("[data-circle-tabs] .tabs__tab.is-active")).toHaveAttribute("href", (await tabs.nth(0).getAttribute("href"))!);
});

test("a circle can have several Leaders, picked straight from the Add role drop-down", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "admin@weallcanada.local", password: "local-admin-pass", turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  const made = await page.request.post("/api/circles/create", {
    headers: { "Content-Type": "application/json", ...asVisitor() },
    data: { name: "Two Leaders Circle", description: "", colorToken: "navy", leadUserIds: [ALEX, MAYA] },
  });
  expect(made.status()).toBe(200);
  const { slug } = await made.json();

  await page.goto(`/stewards/admin/circles?circle=${slug}`);
  const mayaRow = page.locator(`.member-row[data-user-id="${MAYA}"]`);
  await expect(mayaRow.locator(".steward-avatar")).toBeVisible();
  await mayaRow.locator("[data-new-role]").selectOption("leader");
  await expect(page.locator(`.member-row[data-user-id="${MAYA}"] .role-chip[data-role="leader"]`)).toBeVisible();
  await expect(page.locator('.role-chip[data-role="leader"]')).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Give role" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove from circle" })).toHaveCount(0);
  await expect(mayaRow.getByRole("button", { name: "Remove", exact: true })).toBeVisible();
});

test("People: photos, compact table, no Circle lead roles line, Edit profile logs to Activity", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const people = await (await request.get("/stewards/admin/people?q=maya", { headers: { cookie: admin } })).text();
  expect(people).not.toContain("Circle lead roles");
  expect(people).toContain("steward-avatar");
  expect(people).toContain(`href="/stewards/profile?user=${MAYA}"`);

  const editPage = await request.get(`/stewards/profile?user=${MAYA}`, { headers: { cookie: admin } });
  expect(editPage.status()).toBe(200);
  const editHtml = await editPage.text();
  expect(editHtml).toContain("profile as an admin");
  expect(editHtml).toContain(`data-user-id="${MAYA}"`);

  // A non-admin can't use ?user= to edit someone else: they just see their own profile,
  // and the API refuses.
  const alex = await login(request, "alex@weallcanada.local");
  const alexView = await (await request.get(`/stewards/profile?user=${MAYA}`, { headers: { cookie: alex } })).text();
  expect(alexView).not.toContain(`data-user-id="${MAYA}"`);
  const refused = await request.post("/api/profile", {
    headers: json(alex),
    data: { userId: MAYA, display_name: "Hijacked" },
  });
  expect(refused.status()).toBe(403);
});

test("admin Edit profile saves through the page and shows in Activity", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "admin@weallcanada.local", password: "local-admin-pass", turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
  await page.goto(`/stewards/profile?user=${MAYA}`);
  const bio = page.locator('textarea[name="bio"]');
  const original = await bio.inputValue();
  await bio.fill("Bio changed by an admin in a check.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator("#form-status")).toHaveText("Saved.");

  await page.goto("/stewards/admin/activity");
  await expect(page.getByText(/Edited Maya.*profile:.*short bio/).first()).toBeVisible();

  // Put Maya's bio back for other checks.
  await page.goto(`/stewards/profile?user=${MAYA}`);
  await page.locator('textarea[name="bio"]').fill(original);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator("#form-status")).toHaveText("Saved.");
});
