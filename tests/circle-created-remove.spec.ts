import "./sample-data";
import { expect, test } from "@playwright/test";

// 2026-12-19 (Rebecca, Q4.12): circle pages show a "Created" date just above Parent circle; only
// admins can change it (for circles older than the site). Optional elements can be removed with
// the × beside them in the Edit page's side menu. "Policies & agreements" is now "Policies".
//
// Sample data: Grassroots is not used by other tests; Noah (Knowledge Building's
// Leader) isn't an admin; Alex is a plain steward.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.8.${process.pid % 250}.${++visitor}` });
const SLUG = "grassroots";

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
}
const membersCall = (page: any, data: Record<string, unknown>) =>
  page.request.post("/api/circles/members", { data: { slug: SLUG, ...data } });

test("Q4.12: every circle page shows its Created date just above Parent circle", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  const created = page.locator("[data-circle-created]");
  await expect(created).toContainText("Created:");
  // It comes right before the "Subcircle of:" line (was "Part of:" before 2026-12-21).
  const next = await created.evaluate((el) => el.nextElementSibling?.textContent ?? "");
  expect(next).toContain("Subcircle of:");
  // Central Circle has no parent but still shows its Created date.
  await page.goto("/stewards/circles/central");
  await expect(page.locator("[data-circle-created]")).toContainText("Created:");
});

test("Q4.12: only admins can change the Created date", async ({ page }) => {
  // A circle's Leader can't (Noah leads Knowledge Building), nor can a plain steward.
  await signIn(page, "noah@demo.weall.local");
  const lead = await page.request.post("/api/circles/members", {
    data: { slug: "knowledge-building", action: "set_created", date: "2020-01-01" },
  });
  expect(lead.status()).toBe(403);
  await page.goto("/stewards/circles/knowledge-building/edit");
  await expect(page.locator("#created")).toContainText("Only admins can change it.");
  await expect(page.locator("#created-form")).toHaveCount(0);
  await signIn(page, "alex@weallcanada.local");
  expect((await membersCall(page, { action: "set_created", date: "2020-01-01" })).status()).toBe(403);

  // An admin sets an earlier date; bad and future dates are refused.
  await signIn(page, "admin@weallcanada.local");
  expect((await membersCall(page, { action: "set_created", date: "2020-02-30" })).status()).toBe(400);
  expect((await membersCall(page, { action: "set_created", date: "2999-01-01" })).status()).toBe(400);
  expect((await membersCall(page, { action: "set_created", date: "2019-03-15" })).status()).toBe(200);
  await page.goto(`/stewards/circles/${SLUG}`);
  await expect(page.locator("[data-circle-created]")).toHaveText("Created: Mar 15, 2019");

  // It can be set back to the date the circle was added to the site.
  expect((await membersCall(page, { action: "set_created", date: "" })).status()).toBe(200);
  await page.goto(`/stewards/circles/${SLUG}`);
  await expect(page.locator("[data-circle-created]")).not.toContainText("2019");

  // The change is in the activity log.
  await page.goto("/stewards/admin/activity");
  await expect(page.getByText("Set the Created date of Grassroots to 2019-03-15.").first()).toBeVisible();
});

test("Q4.12: a widget can be removed with the × beside it in the Edit page's menu", async ({ page }) => {
  // 2026-12-21: add-ons became widgets; Circle details can't be removed and have no ×.
  await signIn(page, "admin@weallcanada.local");
  const add = await page.request.post("/api/circles/elements", { data: { slug: SLUG, action: "add", key: "forum" } });
  expect(add.status()).toBe(200);
  await page.goto(`/stewards/circles/${SLUG}/edit`);
  const menu = page.getByRole("navigation", { name: "Circle widgets" });
  await expect(menu.getByRole("button", { name: /Remove Circle details/ })).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await menu.getByRole("button", { name: "Remove Forum from the circle page" }).click();
  await expect(menu.locator('[data-unit="forum"]')).toHaveCount(0);
  await expect(menu.locator("[data-add-element='forum']")).toBeVisible();
  await page.goto(`/stewards/circles/${SLUG}`);
  await expect(page.locator("#el-forum")).toHaveCount(0);
});
