import "./sample-data";
import { expect, test } from "@playwright/test";
import { cleanRichText } from "../src/lib/rich-text";

// Roadmap Phase 3b (src/docs/ROADMAP.md): Aims & Domain on circle pages (3.4) and page order (3.5).
// Decisions: Q3.1, Q3.2 (who approves), Q3.5 (two boxes), Q3.6 (approvers' own edits go live),
// Q3.7 (where waiting changes show).
//
// Sample data: Knowledge Building (id 2) sits under Central Circle (no parent set), so Central
// Circle's named roles or an admin approve it; Noah is Knowledge Building's own Leader. Liberating
// Tools (id 4) sits under Knowledge Building, where Noah is Leader and Amara is Delegate; Jonas is
// a plain member there. Policy (id 3) has a change from Owen waiting.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.8.${process.pid % 250}.${++visitor}` });
const TOKEN = "test-token";

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: TOKEN },
  });
  expect(res.status()).toBe(200);
}

let kbVersionId = 0;
let policyVersionId = 0;

const propose = (page: any, circleId: number, aims: string, domain: string) =>
  page.request.post("/api/circles/aims-domain", { data: { action: "propose", circleId, aims, domain } });

test("rich text is cleaned: no scripts, event handlers or unsafe links", () => {
  expect(cleanRichText('<p onclick="x()">Hi <b>there</b></p><script>alert(1)</script>')).toBe(
    "<p>Hi <strong>there</strong></p>",
  );
  expect(cleanRichText('<a href="javascript:alert(1)">bad</a>')).toBe("bad");
  expect(cleanRichText('<a href="jav&#x61;script:alert(1)">bad</a>')).toBe("bad");
  expect(cleanRichText('<img src=x onerror="alert(1)">ok')).toBe("ok");
  expect(cleanRichText('<a href="https://weall.org">ok</a>')).toContain('href="https://weall.org"');
  expect(cleanRichText("<ul><li>one<li>two</ul>")).toBe("<ul><li>one</li><li>two</li></ul>");
  expect(cleanRichText("1 < 2")).toBe("1 &lt; 2");
});

test("3.4: a member's change waits for the parent circle; the approved version stays until then", async ({ page }) => {
  // Alex (plain member of Knowledge Building) proposes a change with the editor.
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  const section = page.locator("#aims-domain");
  await expect(section.getByRole("heading", { name: "Purpose/Aim & Domain" })).toBeVisible();
  await expect(section.locator("[data-ad-approved]")).toContainText("wellbeing economies");
  await expect(section.getByText("What do we want to accomplish?")).toBeVisible();
  await expect(section.getByText("What are the areas of activity?")).toBeVisible();

  await page.getByRole("button", { name: "Propose a change" }).click();
  const dialog = page.locator("#ad-dialog");
  await expect(dialog).toBeVisible();
  const [aimsBox, domainBox] = await dialog.locator("[data-rte-area]").all();
  await aimsBox.fill("Help every circle learn from the others.");
  await domainBox.fill("The Knowledge Commons and how it is organized.");
  await dialog.getByRole("button", { name: "Propose change" }).click();

  // The page still shows the approved version, plus a pending note for members.
  await expect(section.locator("[data-ad-pending]")).toContainText("Proposed change pending approval");
  await expect(section.locator("[data-ad-pending]")).toContainText("a named role of Central Circle or an admin");
  await expect(section.locator("[data-ad-approved]")).toContainText("wellbeing economies");
  await expect(section.locator("[data-ad-approved]")).not.toContainText("learn from the others");
  await expect(section.getByRole("button", { name: "Approve" })).toHaveCount(0);

  // A newer proposal replaces the waiting one; unsafe parts are removed before saving.
  const res = await propose(
    page,
    2,
    '<p>Help every circle <strong>learn from the others</strong>.</p><script>alert(1)</script>',
    '<p onmouseover="x()">The Knowledge Commons.</p>',
  );
  expect(res.status()).toBe(200);
  const json = await res.json();
  expect(json.status).toBe("pending");
  kbVersionId = json.id;
  // Both boxes are required.
  expect((await propose(page, 2, "<p>Aims only</p>", "<p> </p>")).status()).toBe(400);
});

test("3.4: only members propose; only the parent circle's named roles or admins approve", async ({ page }) => {
  // Owen isn't in Knowledge Building: he sees the approved text but no pending note or controls.
  await signIn(page, "owen@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#aims-domain [data-ad-approved]")).toContainText("wellbeing economies");
  await expect(page.locator("#aims-domain [data-ad-pending]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Propose a change" })).toHaveCount(0);
  expect((await propose(page, 2, "<p>a</p>", "<p>b</p>")).status()).toBe(403);

  // Noah leads Knowledge Building itself, but approval belongs to the parent (Central Circle).
  await signIn(page, "noah@demo.weall.local");
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#aims-domain [data-ad-pending]")).toBeVisible();
  await expect(page.locator("#aims-domain").getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.locator("#ad-review")).toHaveCount(0);
  const refused = await page.request.post("/api/circles/aims-domain", {
    data: { action: "approve", versionId: kbVersionId },
  });
  expect(refused.status()).toBe(403);

  // Owen can't approve either.
  await signIn(page, "owen@demo.weall.local");
  const owen = await page.request.post("/api/circles/aims-domain", {
    data: { action: "approve", versionId: kbVersionId },
  });
  expect(owen.status()).toBe(403);
});

test("3.4, Q3.7: the parent circle's Leader sees a waiting change on the Dashboard and approves it", async ({ page }) => {
  await signIn(page, "jonas@demo.weall.local");
  const res = await propose(page, 4, "<p>Collect open tools.</p>", "<p>The open tools list.</p>");
  expect((await res.json()).status).toBe("pending");

  await signIn(page, "noah@demo.weall.local");
  await page.goto("/stewards/dashboard");
  const line = page.locator("[data-ad-waiting]", { hasText: "Liberating Tools" });
  await expect(line).toBeVisible();
  // Knowledge Building's own change isn't Noah's to approve.
  await expect(page.locator("[data-ad-waiting]", { hasText: "Knowledge Building" })).toHaveCount(0);
  await line.getByRole("link", { name: "Review →" }).click();
  await expect(page).toHaveURL(/\/stewards\/circles\/liberating-tools#aims-domain/);
  const lt = page.locator("#aims-domain");
  await lt.getByRole("button", { name: "Approve" }).click();
  await expect(lt.locator("[data-ad-pending]")).toHaveCount(0);
  await expect(lt.locator("[data-ad-approved]")).toContainText("Collect open tools.");
});

test("3.4: an admin approves Knowledge Building's change, with unsafe parts removed", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building#aims-domain");
  const section = page.locator("#aims-domain");
  await expect(section.locator("[data-ad-pending]")).toContainText("learn from the others");
  await section.getByRole("button", { name: "Approve" }).click();
  await expect(section.locator("[data-ad-pending]")).toHaveCount(0);
  await expect(section.locator("[data-ad-approved]")).toContainText("learn from the others");
  await expect(section.locator("[data-ad-approved] strong")).toHaveText("learn from the others");
  await expect(section.locator("script, [onmouseover]")).toHaveCount(0);
  await expect(section).toContainText("Approved");
});

test("3.4, Q3.6: an approver's own change goes live straight away", async ({ page }) => {
  // Amara is Delegate of Knowledge Building, the parent of Liberating Tools, and a member there.
  await signIn(page, "amara@demo.weall.local");
  const res = await propose(page, 4, "<p>Find and share free tools.</p>", "<p>The tools list.</p>");
  expect(res.status()).toBe(200);
  expect((await res.json()).status).toBe("approved");
  await page.goto("/stewards/circles/liberating-tools");
  await expect(page.locator("#aims-domain [data-ad-approved]")).toContainText("Find and share free tools.");
  await expect(page.locator("#aims-domain [data-ad-pending]")).toHaveCount(0);
});

test("3.4, Q3.7: admins see waiting changes on the Admin page; a declined change tells the circle why", async ({ page }) => {
  await signIn(page, "fatima@demo.weall.local");
  const res = await propose(page, 3, "<p>Fatima's aims</p>", "<p>Fatima's domain</p>");
  expect(res.status()).toBe(200);
  policyVersionId = (await res.json()).id;

  await signIn(page, "admin@weallcanada.local");
  await page.goto("/stewards/admin");
  await expect(page.locator("[data-ad-admin-list]")).toContainText("Policy");
  await page.goto("/stewards/circles/policy");
  const section = page.locator("#aims-domain");
  await section.locator("#ad-review input[name=note]").fill("Let's talk at the next meeting first.");
  await section.getByRole("button", { name: "Decline" }).click();
  await expect(section.locator("[data-ad-pending]")).toHaveCount(0);

  await signIn(page, "fatima@demo.weall.local");
  await page.goto("/stewards/circles/policy");
  await expect(page.locator("#aims-domain .ad-declined")).toContainText("Let's talk at the next meeting first.");

  // Approving an already-declined change is refused.
  await signIn(page, "admin@weallcanada.local");
  const again = await page.request.post("/api/circles/aims-domain", {
    data: { action: "approve", versionId: policyVersionId },
  });
  expect(again.status()).toBe(409);
});

test("3.5: the welcome comes first, then Aims & Domain, then the rest; it's in On this page", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  const ids = await page
    .locator(".circle-main > section")
    .evaluateAll((els) => els.map((el) => el.id || el.className));
  const ad = ids.indexOf("aims-domain");
  expect(ad).toBeGreaterThanOrEqual(0);
  expect(ad).toBeLessThanOrEqual(1);
  if (ad === 1) expect(ids[0]).toMatch(/welcome/);
  const toc = page.getByRole("navigation", { name: "On this page" });
  await expect(toc.getByRole("link", { name: "Purpose/Aim & Domain" })).toHaveAttribute("href", "#aims-domain");
});
