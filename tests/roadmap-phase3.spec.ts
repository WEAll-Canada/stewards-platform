import "./sample-data";
import { expect, test } from "@playwright/test";

// Roadmap Phase 3 (src/docs/ROADMAP.md): circle cards with member photos and pop-ups,
// circle page member list, "On this page" links, ToR link, and the non-member view.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.9.${process.pid % 250}.${++visitor}` });
const TOKEN = "test-token";

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
}

test("3.1: circle cards show up to 8 member photos, hover names, and a profile pop-up with Message", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles");

  // Every card's photo row has at most 8 photos; a bigger circle shows "+N" for the rest.
  const rows = page.locator(".face-row");
  expect(await rows.count()).toBeGreaterThan(0);
  for (const row of await rows.all()) {
    expect(await row.locator("button.face").count()).toBeLessThanOrEqual(8);
  }
  const central = page.locator(".circle-card", { has: page.locator('a[href="/stewards/circles/central"]') });
  const centralFaces = await central.locator("button.face").count();
  const more = central.locator(".face--more");
  if (centralFaces === 8) await expect(more).toHaveText(/^\+\d+$/);

  // Hovering a photo shows the name and role (an outline means it isn't clipped away).
  const maya = page.locator("button.face", { hasText: "Maya Chen" }).first();
  await maya.hover();
  await expect(maya.locator(".face__tip")).toHaveCSS("clip-path", "none");
  await expect(maya.locator(".face__tip")).toContainText("Maya Chen");

  // Clicking opens the profile pop-up with photo, name, role, region and interests.
  await maya.click();
  const profile = page.locator("[data-profile-popup]");
  await expect(profile).toBeVisible();
  await expect(profile.locator("[data-pp-name]")).toHaveText("Maya Chen");
  await expect(profile.locator("[data-pp-role]")).not.toBeEmpty();
  await expect(profile.locator("[data-pp-interests] li").first()).toBeVisible();

  // Message swaps to the message pop-up, which sends and offers "Open conversation".
  await profile.locator("[data-pp-message]").click();
  await expect(profile).toBeHidden();
  const message = page.locator("[data-message-popup]");
  await expect(message).toBeVisible();
  await expect(message.locator("[data-mp-name]")).toHaveText("Maya Chen");
  await message.locator("textarea").fill("Hi Maya, saw you on the Circles page.");
  await message.locator("[data-mp-send]").click();
  const open = message.locator("[data-mp-open]");
  await expect(open).toBeVisible();
  await expect(open).toHaveAttribute("href", /\/stewards\/messages\?thread=\d+/);
});

test("3.1: the pop-up never offers Message for yourself", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles");
  // Alex is steward 3.
  await page.locator(`button.face[data-profile*='"id":3,']`).first().click();
  const profile = page.locator("[data-profile-popup]");
  await expect(profile).toBeVisible();
  await expect(profile.locator("[data-pp-message]")).toBeHidden();
});

test("3.2, 3.3, 3.8: a member sees photos with roles, On this page links and the Terms of Reference", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");

  // 2026-12-21: members are no longer listed in a side column. The faces in the header open a
  // members pop-up with photos and roles; picking a person shows their profile beside the list.
  await expect(page.locator("[data-member-faces] img").first()).toBeVisible();
  await page.locator("[data-open-members]").click();
  const popup = page.locator("[data-members-popup]");
  const members = popup.locator(".member");
  expect(await members.count()).toBeGreaterThan(0);
  await expect(members.first().locator("img")).toBeVisible();
  await expect(members.first().locator(".member__roles")).not.toBeEmpty();
  await popup.locator("button.member").first().click();
  await expect(popup.locator("[data-member-panel-body]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Invite a steward" })).toBeVisible();
  await page.keyboard.press("Escape");

  // "On this page" links point at sections that exist.
  const toc = page.getByRole("navigation", { name: "On this page" });
  const hrefs = await toc.locator('ul a[href^="#"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) await expect(page.locator(href!)).toHaveCount(1);

  await expect(toc.getByRole("link", { name: /Terms of Reference/ })).toHaveAttribute("href", /\/stewards\/commons\/\d+/);
});

test("3.6: a non-member sees no add, edit, invite or log controls on a circle page", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/liberating-tools");
  await expect(page.getByRole("heading", { name: "Liberating Tools", level: 1 })).toBeVisible();
  // Everyone who can see the circle can open its members pop-up.
  await page.locator("[data-open-members]").click();
  await expect(page.locator("[data-members-popup] .member").first()).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(page.getByRole("link", { name: "Edit page" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Invite a steward" })).toHaveCount(0);
  await expect(page.locator("#invite-form, #decision-form")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Add resource/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Terms of Reference/ })).toHaveCount(0);
});

test("Q2.9: every circle shows at most one Delegate, Facilitator and Secretary (several Leaders allowed)", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/circles");
  const slugs = await page
    .locator('.circle-card__top a[href^="/stewards/circles/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  expect(slugs.length).toBeGreaterThan(2);
  for (const href of slugs) {
    await page.goto(href);
    // Only a circle's own roles count (Central Circle also lists "via <circle> · Leader").
    const roles = await page
      .locator("[data-members-popup] .member__roles")
      .evaluateAll((els) => els.map((el) => (el.textContent ?? "").split("via ")[0]));
    for (const role of ["Delegate", "Facilitator", "Secretary"]) {
      const holders = roles.filter((r) => new RegExp(`\\b${role}\\b`).test(r)).length;
      expect(holders, `${href}: ${role}`).toBeLessThanOrEqual(1);
    }
  }
});
