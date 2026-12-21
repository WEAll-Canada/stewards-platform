import "./sample-data";
import { expect, test } from "@playwright/test";
import { OPTIONAL_ELEMENTS, STANDARD_ELEMENTS, layoutRows, orderedUnits, reviewIsDue } from "../src/lib/circle-elements";

// Roadmap Phase 4a (src/docs/ROADMAP.md): sociocratic elements side menu (4.1) and element
// list (4.2). Decisions: Q4.1 (standard elements + 12 optional add-ons), Q4.4 (later phases show
// "Coming soon"), Q4.5 (Welcome, Forum, Polls optional), Q4.6 (named roles and admins edit
// add-ons directly, no approval), Q4.7 (circles choose the order; add-ons can sit side by side;
// standard clusters; parent circle under the name).
//
// Sample data (seed/0024_circle_elements.sql): Central Circle has Welcome, Purpose, Policies and
// a past Review date; Knowledge Building has Welcome, Current priorities, Key responsibilities and
// Forum. Noah is Knowledge Building’s Leader; Alex is a plain member there.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.9.${process.pid % 250}.${++visitor}` });

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
}

const elementCall = (page: any, data: Record<string, unknown>) =>
  page.request.post("/api/circles/elements", { data });

test("4.2: the element list matches the decisions", () => {
  expect(STANDARD_ELEMENTS.map((e) => e.key)).toEqual([
    "aims", "domain", "members", "events", "meeting_notes", "agenda",
    "decisions", "resources", "how_to_join", "tor", "parent",
  ]);
  expect(OPTIONAL_ELEMENTS.map((e) => e.label)).toEqual([
    "Welcome statement", "Authority", "Vision & values", "Current priorities",
    "Success measures", "Key responsibilities", "Deliverables", "Policies",
    "Role descriptions", "Transparency", "Circle links",
    "Review date", "Forum", "Polls",
  ]);
  // 2026-12-19: Purpose / Driver and Constraints became "Authority"; reworded questions.
  const help = (key: string) => [...STANDARD_ELEMENTS, ...OPTIONAL_ELEMENTS].find((e) => e.key === key)?.help;
  expect(STANDARD_ELEMENTS.find((e) => e.key === "aims")?.label).toBe("Purpose/Aim");
  expect(help("domain")).toBe("What are the areas of activity?");
  expect(help("purpose")).toBe("What can this circle decide on its own, and where are the limits?");
  expect(help("responsibilities")).toBe("What do we have responsibility for?");
  expect(help("resources_budget")).toBe("What resources do we have access to, and how are we accountable for our outputs?");
  expect(OPTIONAL_ELEMENTS.some((e) => e.key === "constraints")).toBe(false);
  expect(reviewIsDue("2026-12-01", "2026-12-18")).toBe(true);
  expect(reviewIsDue("2027-01-01", "2026-12-18")).toBe(false);
  expect(reviewIsDue("", "2026-12-18")).toBe(false);
});

test("Q4.7: page order and side-by-side rows", () => {
  const none = orderedUnits(new Map());
  expect(none.map((u) => u.key)).toEqual(["aims_domain", "meetings", "agenda_decisions", "resources"]);
  const saved = new Map([
    ["welcome", { position: null, beside_previous: 0 }],
    ["purpose", { position: null, beside_previous: 0 }],
  ]);
  // Default order: Welcome first, add-ons that define the circle after Aims and domain.
  expect(orderedUnits(saved).map((u) => u.key)).toEqual([
    "welcome", "aims_domain", "purpose", "meetings", "agenda_decisions", "resources",
  ]);
  // A chosen order wins; "beside" joins the row above, but never a standard cluster's row.
  const chosen = new Map([
    ["aims_domain", { position: 1, beside_previous: 0 }],
    ["welcome", { position: 2, beside_previous: 1 }],
    ["purpose", { position: 3, beside_previous: 0 }],
    ["policies", { position: 4, beside_previous: 1 }],
    ["meetings", { position: 5, beside_previous: 0 }],
    ["agenda_decisions", { position: 6, beside_previous: 0 }],
    ["resources", { position: 7, beside_previous: 0 }],
  ]);
  const rows = layoutRows(orderedUnits(chosen)).map((r) => r.map((u) => u.key).join("+"));
  expect(rows).toEqual(["aims_domain", "welcome", "purpose+policies", "meetings", "agenda_decisions", "resources"]);
});

test("Q4.7: parent circle sits just under the circle name (with the Created date just above it, Q4.12)", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator(".circle-hero__title + .created-line")).toContainText("Created:");
  await expect(page.locator(".circle-hero__title + .created-line + .parent-line")).toHaveText("Part of: Central Circle");
});

test("4.1: every circle page shows the standard sections and the circle's add-ons", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/central");
  const toc = page.locator(".circle-toc");
  for (const label of ["Purpose/Aim & Domain", "Authority", "Policies", "Review date", "Meetings & events · Meeting notes", "Agenda · Decision log", "Resources"]) {
    await expect(toc.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expect(page.locator("#el-purpose")).toContainText("keep them connected");
  await expect(page.locator("#el-purpose")).toContainText("What can this circle decide on its own");
  await expect(page.locator("#el-review_date")).toContainText("review is due");
  // Standard clusters (Q4.7): Meetings & events beside Meeting notes, Agenda beside Decision log,
  // and the Terms of Reference link just below Aims & Domain.
  await expect(page.locator("#meetings #events")).toBeVisible();
  // Meeting notes were "Coming soon" until Phase 7 built them: now the section lists notes and templates.
  await expect(page.locator("#meetings #meeting-notes")).toContainText("Templates");
  await expect(page.locator("#meetings #meeting-notes")).not.toContainText("Coming soon");
  // The Agenda was a "Coming soon" slot (Q4.4) until Phase 8a built it.
  await expect(page.locator("#agenda-decisions #agenda")).toContainText("Open the agenda");
  await expect(page.locator("#agenda-decisions #agenda")).not.toContainText("Coming soon");
  await expect(page.locator("#agenda-decisions #decisions")).toBeVisible();
  await expect(page.locator("#aims-domain").getByRole("link", { name: /full Terms of Reference/ })).toBeVisible();
  // Elements Central Circle hasn't added don't show.
  await expect(page.locator("#el-deliverables")).toHaveCount(0);
  // A plain steward gets no Edit links on the add-ons.
  await expect(page.locator("#el-purpose").getByRole("link", { name: "Edit" })).toHaveCount(0);

  // Forum is an optional add-on (Q4.5). It was a "Coming soon" slot (Q4.4) until Phase 9a built it.
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#el-forum")).toContainText("Spring learning series");
  await expect(page.locator("#el-forum")).not.toContainText("Coming soon");
  await expect(page.locator("#el-priorities")).toContainText("Organize the Knowledge Commons");
});

test("4.1: the Edit page menu locks the standard elements and offers the rest", async ({ page }) => {
  await signIn(page, "noah@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building/edit");
  const menu = page.getByRole("navigation", { name: "Circle elements" });
  await expect(menu.getByRole("link", { name: /Purpose\/Aim & Domain.*can’t be removed/ })).toBeVisible();
  await expect(menu.getByRole("link", { name: /Agenda · Decision log.*can’t be removed/ })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Current priorities" })).toBeVisible();
  await expect(menu.locator("[data-add-element]", { hasText: "Purpose/Aim" })).toHaveCount(0);
  // One list in page order: standard and added elements together.
  const order = await menu.locator("[data-element-order] [data-unit]").evaluateAll((lis) => lis.map((li) => (li as HTMLElement).dataset.unit));
  expect(order).toEqual(["welcome", "aims_domain", "priorities", "responsibilities", "meetings", "agenda_decisions", "resources", "forum"]);

  // Add Deliverables from the menu, fill it in, and it shows on the circle page.
  await menu.getByRole("button", { name: /Deliverables/ }).click();
  const section = page.locator("#el-deliverables");
  await expect(section).toBeVisible();
  await expect(menu.getByRole("link", { name: "Deliverables" })).toBeVisible();
  await section.locator("[data-rte-area]").fill("A yearly report on the Commons.");
  await section.getByRole("button", { name: "Save Deliverables" }).click();
  await expect(section.locator("[data-element-status]")).toHaveText("Saved. It shows on the circle page.");

  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#el-deliverables")).toContainText("A yearly report on the Commons.");
});

test("Q4.7: keyboard mode — a Leader chooses the order and puts add-ons side by side", async ({ page }) => {
  // Iris leads Liberating Tools, which has no add-ons in the sample data.
  await signIn(page, "iris@demo.weall.local");
  for (const key of ["purpose", "policies"]) {
    const res = await elementCall(page, { slug: "liberating-tools", action: "save", key, html: `<p>Our ${key}.</p>` });
    expect(res.status()).toBe(200);
  }
  await page.goto("/stewards/circles/liberating-tools/edit");
  const menu = page.getByRole("navigation", { name: "Circle elements" });
  const status = menu.locator("[data-order-status]");
  // Dragging is the default; the small Keyboard button switches to arrow buttons and "Beside" boxes.
  await expect(menu.getByRole("button", { name: "Move Authority up" })).toBeHidden();
  await menu.getByRole("button", { name: "Reorder with keyboard" }).click();
  await expect(menu.getByRole("button", { name: "Reorder with keyboard" })).toHaveAttribute("aria-pressed", "true");
  // Standard clusters can't sit beside anything, so their rows have no "Beside" box.
  await expect(menu.locator('[data-unit="meetings"] [data-beside]')).toHaveCount(0);
  await menu.locator('[data-unit="policies"] [data-beside]').check();
  await expect(status).toHaveText("Order saved. The circle page shows it.");
  await menu.getByRole("button", { name: "Move Authority up" }).click();
  await expect(status).toHaveText("Order saved. The circle page shows it.");
  // Policies followed Purpose's move, so it can't sit beside Aims and domain any more.
  await expect(menu.locator('[data-unit="policies"] [data-beside]')).not.toBeChecked();
  await menu.locator('[data-unit="policies"] [data-beside]').waitFor();
  const order = await menu.locator("[data-element-order] [data-unit]").evaluateAll((lis) => lis.map((li) => (li as HTMLElement).dataset.unit));
  expect(order.slice(0, 3)).toEqual(["purpose", "aims_domain", "policies"]);

  // Move Policies up beside Purpose.
  await menu.getByRole("button", { name: "Move Policies up" }).click();
  await expect(status).toHaveText("Order saved. The circle page shows it.");
  await menu.locator('[data-unit="policies"] [data-beside]').check();
  await expect(status).toHaveText("Order saved. The circle page shows it.");

  await page.goto("/stewards/circles/liberating-tools");
  const placed = await page.locator(".circle-main > *").evaluateAll((els) =>
    els.map((el) => `${el.id}:${(el as HTMLElement).dataset.span ?? ""}`),
  );
  expect(placed.slice(0, 3)).toEqual(["el-purpose:3", "el-policies:3", "aims-domain:"]);
});

test("Q4.7: drag and drop — move an element, drop an add-on beside another, drag it back out", async ({ page }) => {
  await signIn(page, "iris@demo.weall.local");
  await page.goto("/stewards/circles/liberating-tools/edit");
  const menu = page.getByRole("navigation", { name: "Circle elements" });
  // The previous test left keyboard mode on in this browser; switch back to dragging.
  const toggle = menu.getByRole("button", { name: "Reorder with keyboard" });
  if ((await toggle.getAttribute("aria-pressed")) === "true") await toggle.click();
  const status = menu.locator("[data-order-status]");
  const item = (key: string) => menu.locator(`[data-unit="${key}"]`);
  const order = () =>
    menu.locator("[data-element-order] [data-unit]").evaluateAll((lis) =>
      lis.map((li) => `${(li as HTMLElement).dataset.unit}${li.classList.contains("is-beside") ? "(beside)" : ""}`),
    );
  async function dragTo(key: string, x: number, y: number) {
    const handle = item(key).locator("[data-drag-handle]");
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 });
    await page.mouse.up();
    await expect(status).toHaveText("Order saved. The circle page shows it.");
    await status.evaluate((el) => (el.textContent = ""));
  }

  // Start: Purpose and Policies side by side, then Aims and domain.
  expect((await order()).slice(0, 3)).toEqual(["purpose", "policies(beside)", "aims_domain"]);

  // Drag Policies out below Aims and domain: it gets its own row.
  const ad = (await item("aims_domain").boundingBox())!;
  await dragTo("policies", ad.x + 30, ad.y + ad.height * 0.8);
  expect((await order()).slice(0, 3)).toEqual(["purpose", "aims_domain", "policies"]);

  // Nothing can be dropped beside a standard pair: hovering its right half just moves Purpose
  // between rows.
  const mt = (await item("meetings").boundingBox())!;
  const grip = (await item("purpose").locator("[data-drag-handle]").boundingBox())!;
  await page.mouse.move(grip.x + 3, grip.y + 3);
  await page.mouse.down();
  await page.mouse.move(mt.x + mt.width * 0.85, mt.y + mt.height * 0.3);
  await expect(menu.locator(".drop-beside")).toHaveCount(0);
  await page.mouse.up();
  // Purpose was already just above Meetings, so nothing changed.
  expect((await order()).slice(0, 4)).toEqual(["aims_domain", "policies", "purpose", "meetings"]);

  // Drop Purpose on the right half of Policies: they sit side by side again.
  const pol = (await item("policies").boundingBox())!;
  await dragTo("purpose", pol.x + pol.width * 0.85, pol.y + pol.height / 2);
  expect((await order()).slice(0, 3)).toEqual(["aims_domain", "policies", "purpose(beside)"]);

  await page.goto("/stewards/circles/liberating-tools");
  const placed = await page.locator(".circle-main > *").evaluateAll((els) =>
    els.map((el) => `${el.id}:${(el as HTMLElement).dataset.span ?? ""}`),
  );
  expect(placed.slice(0, 1)).toEqual(["aims-domain:"]);
  expect(placed).toContain("el-policies:3");
  expect(placed).toContain("el-purpose:3");
});

test("4.1, Q4.6: only named roles and admins change elements; standard ones can't be removed", async ({ page }) => {
  // Alex is a plain member of Knowledge Building.
  await signIn(page, "alex@weallcanada.local");
  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "dependencies" })).status()).toBe(403);
  expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key: "forum" })).status()).toBe(403);
  expect((await elementCall(page, { slug: "knowledge-building", action: "order", order: [] })).status()).toBe(403);
  const edit = await page.goto("/stewards/circles/knowledge-building/edit");
  expect(page.url()).not.toContain("/edit");
  expect(edit?.status()).toBe(200);

  await signIn(page, "noah@demo.weall.local");
  expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key: "aims" })).status()).toBe(400);
  expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key: "decisions" })).status()).toBe(400);
  // Order must list every section once.
  expect((await elementCall(page, { slug: "knowledge-building", action: "order", order: [{ key: "aims_domain" }] })).status()).toBe(409);
  // Noah isn’t a named role in Policy.
  expect((await elementCall(page, { slug: "policy", action: "add", key: "purpose" })).status()).toBe(403);

  // Constraints is no longer offered (merged into Authority).
  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "constraints" })).status()).toBe(400);

  // Unsafe parts are removed before saving.
  const saved = await elementCall(page, {
    slug: "knowledge-building",
    action: "save",
    key: "dependencies",
    html: '<p onclick="x()">No spending without consent.</p><script>alert(1)</script>',
  });
  expect(saved.status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#el-dependencies")).toContainText("No spending without consent.");
  expect(await page.locator("#el-dependencies .rich-text").innerHTML()).not.toContain("onclick");
});

test("4.1: removing an element hides it; adding it again brings its text back", async ({ page }) => {
  await signIn(page, "noah@demo.weall.local");
  expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key: "dependencies" })).status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#el-dependencies")).toHaveCount(0);

  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "dependencies" })).status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#el-dependencies")).toContainText("No spending without consent.");

  // Each change is in the activity log.
  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/admin/activity");
  await expect(page.getByText("Removed “Circle links” from Knowledge Building.").first()).toBeVisible();
});
