import "./sample-data";
import { expect, test } from "@playwright/test";

// Client revisions, 2026-12-21: the circle page.
// - "Circle details" (name, one-line purpose, colour mark, How to join, Created date, Subcircle of,
//   Status: Active / Inactive, About this circle with two approval boxes) sit above the widgets,
//   with no 🔒. About this circle shows "Draft – pending <circle(s)> approval" until both are ticked.
// - Members who hold a role in the circle (and admins) edit the details; plain members can't.
// - Widgets: Text / Photo (named; as many as you like), Meetings & events (with "Add meeting/event"
//   for every member), Meeting notes, Decision log, Resources, Forum; Polls greyed out.
// - The header shows up to 8 member faces then "+N more"; they open a members pop-up where a
//   person's profile opens beside the list with an envelope to message them.
//
// Sample data: Noah leads Knowledge Building, where Alex is a plain member. Policy sits under
// Central Circle (no parent set); Alex isn't in Policy. Central Circle has more than 8 members.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.12.${process.pid % 250}.${++visitor}` });

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
}
const update = (page: any, data: Record<string, unknown>) => page.request.post("/api/circles/update", { data });
const elementCall = (page: any, data: Record<string, unknown>) => page.request.post("/api/circles/elements", { data });

test("Circle details come first on the Edit page, with the listed fields and no lock icons", async ({ page }) => {
  await signIn(page, "noah@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building/edit");
  const details = page.locator("#details");
  await expect(details.getByRole("heading", { name: "Circle details" })).toBeVisible();
  for (const label of ["Name", "One line purpose statement", "Colour mark", "How to join", "Created date", "Subcircle of", "Status", "About this circle", "Approved by this circle", "Approved by parent circle"]) {
    await expect(details).toContainText(label);
  }
  // Above every widget.
  const ids = await page.locator(".edit-main > section").evaluateAll((els) => els.map((el) => el.id));
  expect(ids[0]).toBe("details");
  expect(ids.indexOf("details")).toBeLessThan(ids.findIndex((id) => id.startsWith("el-")));
  expect(await page.content()).not.toContain("🔒");
  // How to join starts with the sample text; Subcircle of defaults to Central Circle.
  await expect(details.locator("textarea[name=howToJoin]")).toHaveValue("Join one of our open meetings and let us know if you are interested.");
  await expect(details.locator("select[name=parentId] option:checked")).toHaveText("Central Circle");
  // About this circle starts with the default headings.
  const about = details.locator("#about [data-rte-area]");
  for (const heading of ["Welcome!", "Purpose", "Key responsibilities", "Policies"]) {
    await expect(about.locator("h3", { hasText: heading })).toHaveCount(1);
  }

  // Central Circle has no parent.
  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/circles/central/edit");
  await expect(page.locator("#details #parent")).toContainText("it has no parent");
  await expect(page.locator("#details")).not.toContainText("Approved by parent circle");
});

test("Status is only Active or Inactive", async ({ page }) => {
  await signIn(page, "noah@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building/edit");
  const options = await page
    .locator("#details select[name=status] option")
    .evaluateAll((os) => os.map((o) => `${(o as HTMLOptionElement).value}:${o.textContent?.trim()}`));
  expect(options).toEqual(["active:Active", "dormant:Inactive"]);
  const html = (await page.content()).toLowerCase();
  expect(html).not.toContain("open to join");
  expect(html).not.toContain("dormant (");
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("[data-circle-status]")).toHaveText("Active");
});

test("About this circle's draft label names the circles still to approve, and goes once both boxes are ticked", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  expect((await update(page, { slug: "policy", aboutApprovedCircle: false, aboutApprovedParent: false })).status()).toBe(200);

  // Everyone who can see the circle sees it (Alex isn't in Policy).
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/policy");
  const label = page.locator("#about [data-about-draft]");
  await expect(label).toHaveText("Draft – pending Policy and Central Circle approval");
  await expect(label).toHaveCSS("font-style", "italic");
  // It comes right after the heading text.
  await expect(page.locator("#about-heading")).toContainText("About this circle");

  await signIn(page, "admin@weallcanada.local");
  await update(page, { slug: "policy", aboutApprovedCircle: true });
  await page.goto("/stewards/circles/policy");
  await expect(label).toHaveText("Draft – pending Central Circle approval");
  await update(page, { slug: "policy", aboutApprovedCircle: false, aboutApprovedParent: true });
  await page.goto("/stewards/circles/policy");
  await expect(label).toHaveText("Draft – pending Policy approval");

  // Ticking both on the Edit page removes the label; changing the text doesn't untick anything.
  await page.goto("/stewards/circles/policy/edit");
  await page.locator("#details input[name=aboutApprovedCircle]").check();
  await page.locator("#details input[name=aboutApprovedParent]").check();
  await page.locator("#details #about [data-rte-area] h3").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" to Policy");
  await page.locator("#details").getByRole("button", { name: "Save circle details" }).click();
  await expect(page.locator("#details-status")).toHaveText("Saved. The circle page shows the changes.");
  await page.goto("/stewards/circles/policy");
  await expect(page.locator("#about [data-about-draft]")).toHaveCount(0);
  await expect(page.locator("#about")).toContainText("Welcome! to Policy");
  expect((await update(page, { slug: "policy", aboutHtml: "<h3>Welcome!</h3><p>Changed again.</p>" })).status()).toBe(200);
  await page.goto("/stewards/circles/policy");
  await expect(page.locator("#about [data-about-draft]")).toHaveCount(0);
});

test("A role holder can edit Circle details; a plain member can't", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  expect((await update(page, { slug: "knowledge-building", description: "Alex was here." })).status()).toBe(403);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.getByRole("link", { name: "Edit page" })).toHaveCount(0);
  await page.goto("/stewards/circles/knowledge-building/edit");
  expect(page.url()).not.toContain("/edit");

  await signIn(page, "noah@demo.weall.local");
  const res = await update(page, {
    slug: "knowledge-building",
    howToJoin: "Come to our Thursday call.",
    status: "active",
    aboutApprovedCircle: true,
  });
  expect(res.status()).toBe(200);
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.getByRole("link", { name: "Edit page" })).toBeVisible();

  // A steward who isn't a member sees the How to join text from the button.
  await signIn(page, "owen@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building");
  await page.getByRole("button", { name: "How to join" }).click();
  await expect(page.locator("[data-how-to-join-text]")).toHaveText("Come to our Thursday call.");
});

test("Two named Text / Photo widgets show by name in the Edit page's list; Polls is greyed out", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  const keys: string[] = [];
  for (const title of ["Our story", "Photos from the retreat"]) {
    const res = await elementCall(page, { slug: "policy", action: "add", key: "text", title });
    expect(res.status()).toBe(200);
    keys.push((await res.json()).key);
  }
  expect(keys[0]).not.toBe(keys[1]);
  await page.goto("/stewards/circles/policy/edit");
  const menu = page.getByRole("navigation", { name: "Circle widgets" });
  await expect(menu.locator(`[data-element-order] [data-unit="${keys[0]}"]`)).toContainText("Our story");
  await expect(menu.locator(`[data-element-order] [data-unit="${keys[1]}"]`)).toContainText("Photos from the retreat");
  await expect(menu.locator(`[data-unit="${keys[0]}"] [data-drag-handle]`)).toHaveCount(1);

  const polls = menu.locator("[data-add-element='polls']");
  await expect(polls).toBeDisabled();
  await expect(polls).toContainText("coming soon");
  expect((await elementCall(page, { slug: "policy", action: "add", key: "polls" })).status()).toBe(400);

  // Text / Photo can always be added again; it asks for a name.
  await menu.locator("[data-add-element='text']").click();
  await expect(menu.locator("[data-new-text-form] input[name=title]")).toBeVisible();
});

test("Meetings & events has an Add meeting/event button for every member", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#events [data-add-circle-event]")).toHaveAttribute(
    "href",
    "/stewards/events?new=1&circle=knowledge-building",
  );
  await expect(page.locator("#events [data-add-circle-event]")).toHaveText("Add meeting/event");
  // Not for stewards outside the circle.
  await page.goto("/stewards/circles/policy");
  await expect(page.locator("[data-add-circle-event]")).toHaveCount(0);
});

test("The header shows at most 8 faces then +N more; the pop-up shows a person's profile with a message envelope", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/central");
  // The old members column is gone.
  await expect(page.locator(".circle-side .member")).toHaveCount(0);
  const faces = page.locator("[data-member-faces] img");
  await expect(faces).toHaveCount(8);

  await page.locator("[data-open-members]").click();
  const popup = page.locator("[data-members-popup]");
  await expect(popup).toBeVisible();
  const total = await popup.locator(".member").count();
  expect(total).toBeGreaterThan(8);
  await expect(page.locator("[data-faces-more]")).toHaveText(`+${total - 8} more`);
  await expect(popup.locator(".member__roles").first()).not.toBeEmpty();

  const person = popup.locator(`button.member[data-member-card*='"canMessage":true']`).first();
  const name = (await person.locator(".member__name").textContent())!.trim();
  await person.click();
  const panel = popup.locator("[data-member-panel-body]");
  await expect(panel).toBeVisible();
  await expect(panel.locator("[data-mpanel-name]")).toHaveText(name);
  const envelope = panel.getByRole("button", { name: `Message ${name}` });
  await expect(envelope).toBeVisible();
  await envelope.click();
  await expect(page.locator("[data-message-popup]")).toBeVisible();
  await expect(page.locator("[data-message-popup] [data-mp-name]")).toHaveText(name);
});
