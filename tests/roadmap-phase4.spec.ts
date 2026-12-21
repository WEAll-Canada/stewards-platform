import "./sample-data";
import { expect, test } from "@playwright/test";
import { WIDGETS, aboutDraftLabel, layoutRows, orderedWidgets, reviewIsDue } from "../src/lib/circle-elements";

// Roadmap Phase 4a (src/docs/ROADMAP.md): the circle page's parts (4.1, 4.2) and their order (Q4.7).
//
// 2026-12-21 (client revisions): standard elements and the 🔒 are gone. Every circle page has
// "Circle details" (name, purpose line, colour mark, How to join, Created, Subcircle of, status and
// About this circle) above its widgets. Widgets (Text / Photo — named, as many as you like —,
// Meetings & events, Meeting notes, Decision log, Resources, Forum; Polls coming soon) can be added,
// removed and dragged into order by the circle's role holders and admins. Older add-ons (Welcome,
// Authority, Policies, Review date…) show as Text / Photo widgets under their old names.
//
// Sample data (tests/fixtures/sample-data.sql): Central Circle has Welcome, Authority (purpose),
// Policies and a past Review date; Knowledge Building has Welcome, Current priorities, Key
// responsibilities and Forum. Noah is Knowledge Building’s Leader; Alex is a plain member there.
// Iris leads Liberating Tools, which has no widgets of its own.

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

let purposeKey = "";
let policiesKey = "";

test("4.2: the widget list and the About draft label", () => {
  expect(WIDGETS.map((w) => w.label)).toEqual([
    "Text / Photo", "Meetings & events", "Meeting notes", "Decision log", "Resources", "Forum", "Polls",
  ]);
  expect(WIDGETS.filter((w) => w.comingSoon).map((w) => w.type)).toEqual(["polls"]);
  expect(WIDGETS.filter((w) => w.defaultOn).map((w) => w.type)).toEqual(["events", "meeting_notes", "decisions", "resources"]);
  expect(aboutDraftLabel({ circleName: "Policy", parentName: "Central Circle", approvedByCircle: false, approvedByParent: false })).toBe(
    "Draft – pending Policy and Central Circle approval",
  );
  expect(aboutDraftLabel({ circleName: "Policy", parentName: "Central Circle", approvedByCircle: true, approvedByParent: false })).toBe(
    "Draft – pending Central Circle approval",
  );
  expect(aboutDraftLabel({ circleName: "Policy", parentName: "Central Circle", approvedByCircle: false, approvedByParent: true })).toBe(
    "Draft – pending Policy approval",
  );
  expect(aboutDraftLabel({ circleName: "Policy", parentName: "Central Circle", approvedByCircle: true, approvedByParent: true })).toBeNull();
  // Central Circle has no parent: only its own approval counts.
  expect(aboutDraftLabel({ circleName: "Central Circle", parentName: null, approvedByCircle: true, approvedByParent: false })).toBeNull();
  expect(reviewIsDue("2026-12-01", "2026-12-18")).toBe(true);
  expect(reviewIsDue("2027-01-01", "2026-12-18")).toBe(false);
  expect(reviewIsDue("", "2026-12-18")).toBe(false);
});

test("Q4.7: widget order and side-by-side rows", () => {
  const none = orderedWidgets(new Map());
  expect(none.map((u) => u.key)).toEqual(["events", "meeting_notes", "decisions", "resources"]);
  // Meeting notes sit beside Meetings & events until the circle moves them.
  expect(layoutRows(none).map((r) => r.map((u) => u.key).join("+"))).toEqual(["events+meeting_notes", "decisions", "resources"]);
  // A removed default widget stays hidden; older add-ons are Text / Photo widgets under their old name.
  const saved = new Map([
    ["welcome", { position: null, beside_previous: 0 }],
    ["purpose", { position: null, beside_previous: 0 }],
    ["text_abc123", { position: null, beside_previous: 0, title: "Our story" }],
    ["aims_domain", { position: 1, beside_previous: 0 }],
  ]);
  const placed = orderedWidgets(saved, new Set(["resources"]));
  expect(placed.map((u) => u.key)).toEqual(["welcome", "purpose", "text_abc123", "events", "meeting_notes", "decisions"]);
  expect(placed.map((u) => u.label).slice(0, 3)).toEqual(["Welcome", "Authority", "Our story"]);
  // A chosen order wins; "beside" joins the row above (up to 3 in a row).
  const chosen = new Map([
    ["decisions", { position: 1, beside_previous: 0 }],
    ["text_a1b2", { position: 2, beside_previous: 1, title: "A" }],
    ["events", { position: 3, beside_previous: 0 }],
    ["meeting_notes", { position: 4, beside_previous: 0 }],
    ["resources", { position: 5, beside_previous: 1 }],
  ]);
  const rows = layoutRows(orderedWidgets(chosen)).map((r) => r.map((u) => u.key).join("+"));
  expect(rows).toEqual(["decisions+text_a1b2", "events", "meeting_notes+resources"]);
});

test("Q4.7: Subcircle of sits just under the circle name (with the Created date just above it, Q4.12)", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator(".circle-hero__title + .created-line")).toContainText("Created:");
  await expect(page.locator(".circle-hero__title + .created-line + .parent-line")).toHaveText("Subcircle of: Central Circle");
});

test("4.1: every circle page shows About this circle, then its widgets", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/central");
  const toc = page.locator(".circle-toc");
  for (const label of ["About this circle", "Authority", "Policies", "Review date", "Meetings & events", "Meeting notes", "Decision log", "Resources"]) {
    await expect(toc.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expect(page.locator("#el-purpose")).toContainText("keep them connected");
  await expect(page.locator("#el-review_date")).toContainText("review is due");
  await expect(page.locator("#events")).toBeVisible();
  await expect(page.locator("#meeting-notes")).toContainText("Templates");
  await expect(page.locator("#agenda-decisions #agenda")).toContainText("Open the agenda");
  await expect(page.locator("#agenda-decisions #decisions")).toBeVisible();
  // No 🔒 anywhere, and widgets Central Circle hasn't added don't show.
  expect(await page.content()).not.toContain("🔒");
  await expect(page.locator("#el-deliverables")).toHaveCount(0);
  // A plain steward gets no Edit links on the widgets.
  await expect(page.locator("#el-purpose").getByRole("link", { name: "Edit" })).toHaveCount(0);

  await page.goto("/stewards/circles/knowledge-building");
  // The Forum widget links to the circle's forum section (its threads are built by the forum work).
  await expect(page.locator("#el-forum a[href^='/stewards/forums/']").first()).toBeVisible();
  await expect(page.locator("#el-priorities")).toContainText("Organize the Knowledge Commons");
});

test("4.1: the Edit page lists Circle details first, then the widgets in page order, and adds a named Text / Photo widget", async ({ page }) => {
  await signIn(page, "noah@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building/edit");
  const menu = page.getByRole("navigation", { name: "Circle widgets" });
  await expect(menu.getByRole("link", { name: "Circle details" })).toBeVisible();
  expect(await menu.innerText()).not.toContain("🔒");
  const order = await menu.locator("[data-element-order] [data-unit]").evaluateAll((lis) => lis.map((li) => (li as HTMLElement).dataset.unit));
  expect(order).toEqual(["welcome", "priorities", "responsibilities", "events", "meeting_notes", "decisions", "resources", "forum"]);
  await expect(menu.getByRole("link", { name: "Current priorities" })).toBeVisible();

  // Add a Text / Photo widget: it asks for a name, which then shows in the list.
  await menu.locator("[data-add-element='text']").click();
  await menu.locator("[data-new-text-form] input[name=title]").fill("Deliverables");
  await menu.locator("[data-new-text-form]").getByRole("button", { name: "Add" }).click();
  await expect(menu.getByRole("link", { name: "Deliverables" })).toBeVisible();
  const key = await menu.locator("[data-element-order] li[data-label='Deliverables']").getAttribute("data-unit");
  expect(key).toMatch(/^text_/);
  const section = page.locator(`#el-${key}`);
  await section.locator("[data-rte-area]").fill("A yearly report on the Commons.");
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.locator("[data-element-status]")).toHaveText("Saved. It shows on the circle page.");

  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator(`#el-${key}`)).toContainText("Deliverables");
  await expect(page.locator(`#el-${key}`)).toContainText("A yearly report on the Commons.");
});

test("Q4.7: keyboard mode — a Leader chooses the order and puts widgets side by side", async ({ page }) => {
  await signIn(page, "iris@demo.weall.local");
  for (const [title, set] of [
    ["Our purpose", (k: string) => (purposeKey = k)],
    ["Our policies", (k: string) => (policiesKey = k)],
  ] as const) {
    const res = await elementCall(page, { slug: "liberating-tools", action: "add", key: "text", title });
    expect(res.status()).toBe(200);
    const key = (await res.json()).key as string;
    set(key);
    const saved = await elementCall(page, { slug: "liberating-tools", action: "save", key, title, html: `<p>${title}.</p>` });
    expect(saved.status()).toBe(200);
  }
  await page.goto("/stewards/circles/liberating-tools/edit");
  const menu = page.getByRole("navigation", { name: "Circle widgets" });
  const status = menu.locator("[data-order-status]");
  // Dragging is the default; the small Keyboard button switches to arrow buttons and "Beside" boxes.
  await expect(menu.getByRole("button", { name: "Move Our purpose up" })).toBeHidden();
  await menu.getByRole("button", { name: "Reorder with keyboard" }).click();
  await expect(menu.getByRole("button", { name: "Reorder with keyboard" })).toHaveAttribute("aria-pressed", "true");
  const order = () =>
    menu.locator("[data-element-order] [data-unit]").evaluateAll((lis) => lis.map((li) => (li as HTMLElement).dataset.unit));
  expect((await order()).slice(0, 2)).toEqual([purposeKey, policiesKey]);
  // Move Meetings & events to the top, then put Our policies beside Our purpose.
  await menu.getByRole("button", { name: "Move Meetings & events up" }).click();
  await expect(status).toHaveText("Order saved. The circle page shows it.");
  await menu.getByRole("button", { name: "Move Meetings & events up" }).click();
  await expect(status).toHaveText("Order saved. The circle page shows it.");
  expect((await order()).slice(0, 3)).toEqual(["events", purposeKey, policiesKey]);
  // Meeting notes start beside the widget above them; give them their own row.
  await menu.locator('[data-unit="meeting_notes"] [data-beside]').uncheck();
  await expect(status).toHaveText("Order saved. The circle page shows it.");
  await menu.locator(`[data-unit="${policiesKey}"] [data-beside]`).check();
  await expect(status).toHaveText("Order saved. The circle page shows it.");

  await page.goto("/stewards/circles/liberating-tools");
  const placed = await page.locator(".circle-main > *").evaluateAll((els) =>
    els.map((el) => `${el.id}:${(el as HTMLElement).dataset.span ?? ""}`),
  );
  expect(placed.slice(0, 4)).toEqual(["about:", "events:6", `el-${purposeKey}:3`, `el-${policiesKey}:3`]);
});

test("Q4.7: drag and drop — move a widget, drop it beside another, drag it back out", async ({ page }) => {
  await signIn(page, "iris@demo.weall.local");
  await page.goto("/stewards/circles/liberating-tools/edit");
  const menu = page.getByRole("navigation", { name: "Circle widgets" });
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

  expect((await order()).slice(0, 3)).toEqual(["events", purposeKey, `${policiesKey}(beside)`]);

  // Drag Our policies out below Decision log: it gets its own row.
  const dl = (await item("decisions").boundingBox())!;
  await dragTo(policiesKey, dl.x + 30, dl.y + dl.height * 0.8);
  const after = await order();
  expect(after.indexOf(policiesKey)).toBe(after.indexOf("decisions") + 1);

  // Drag Our policies back up onto the right half of Our purpose: they sit side by side again.
  // (Dragging upward, so lifting the widget doesn't shift the row it's dropped on.)
  const pur = (await item(purposeKey).boundingBox())!;
  await dragTo(policiesKey, pur.x + pur.width * 0.85, pur.y + pur.height / 2);
  const paired = await order();
  expect(paired.indexOf(`${policiesKey}(beside)`)).toBe(paired.indexOf(purposeKey) + 1);

  await page.goto("/stewards/circles/liberating-tools");
  const placed = await page.locator(".circle-main > *").evaluateAll((els) =>
    els.map((el) => `${el.id}:${(el as HTMLElement).dataset.span ?? ""}`),
  );
  expect(placed[0]).toBe("about:");
  expect(placed).toContain(`el-${policiesKey}:3`);
  expect(placed).toContain(`el-${purposeKey}:3`);
});

test("4.1, Q4.6: only role holders and admins change widgets; Circle details can't be removed", async ({ page }) => {
  // Alex is a plain member of Knowledge Building.
  await signIn(page, "alex@weallcanada.local");
  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "text", title: "Mine" })).status()).toBe(403);
  expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key: "forum" })).status()).toBe(403);
  expect((await elementCall(page, { slug: "knowledge-building", action: "order", order: [] })).status()).toBe(403);
  const edit = await page.goto("/stewards/circles/knowledge-building/edit");
  expect(page.url()).not.toContain("/edit");
  expect(edit?.status()).toBe(200);

  await signIn(page, "noah@demo.weall.local");
  // Retired or unknown parts aren't widgets.
  for (const key of ["aims", "aims_domain", "details", "about"]) {
    expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key })).status()).toBe(400);
  }
  // Polls is coming soon; Constraints is no longer offered; a Text / Photo widget needs a name.
  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "polls" })).status()).toBe(400);
  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "constraints" })).status()).toBe(400);
  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "text", title: " " })).status()).toBe(400);
  // Order must list every widget once.
  expect((await elementCall(page, { slug: "knowledge-building", action: "order", order: [{ key: "events" }] })).status()).toBe(409);
  // Noah isn’t a role holder in Policy.
  expect((await elementCall(page, { slug: "policy", action: "add", key: "text", title: "Ours" })).status()).toBe(403);

  // Unsafe parts are removed before saving.
  const added = await elementCall(page, { slug: "knowledge-building", action: "add", key: "text", title: "Circle links" });
  const key = (await added.json()).key as string;
  const saved = await elementCall(page, {
    slug: "knowledge-building",
    action: "save",
    key,
    title: "Circle links",
    html: '<p onclick="x()">No spending without consent.</p><script>alert(1)</script>',
  });
  expect(saved.status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator(`#el-${key}`)).toContainText("No spending without consent.");
  expect(await page.locator(`#el-${key} .rich-text`).innerHTML()).not.toContain("onclick");
});

test("4.1: removing a widget hides it; adding it again brings it back", async ({ page }) => {
  await signIn(page, "noah@demo.weall.local");
  expect((await elementCall(page, { slug: "knowledge-building", action: "remove", key: "decisions" })).status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#agenda-decisions")).toHaveCount(0);
  await page.goto("/stewards/circles/knowledge-building/edit");
  await expect(page.locator("[data-add-element='decisions']")).toBeVisible();

  expect((await elementCall(page, { slug: "knowledge-building", action: "add", key: "decisions" })).status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#agenda-decisions #decisions")).toBeVisible();

  // Each change is in the activity log.
  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/admin/activity");
  await expect(page.getByText("Removed the widget “Decision log” from Knowledge Building.").first()).toBeVisible();
});
