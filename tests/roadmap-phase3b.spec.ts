import "./sample-data";
import { expect, test } from "@playwright/test";
import { cleanRichText } from "../src/lib/rich-text";

// Roadmap Phase 3b (src/docs/ROADMAP.md): Aims & Domain (3.4) and page order (3.5).
// Decisions: Q3.1, Q3.2 (who approves), Q3.5 (two boxes), Q3.6 (approvers' own edits go live).
//
// 2026-12-21 (client revisions): the Purpose/Aim & Domain section is retired from circle pages;
// "About this circle" (with its own trust-based approval boxes) replaced it and comes first. The
// saved Aims & Domain data and its API are kept, so the approval rules are still checked here
// through the API; the page checks now look for About this circle instead.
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
const review = (page: any, action: "approve" | "decline", versionId: number, note = "") =>
  page.request.post("/api/circles/aims-domain", { data: { action, versionId, note } });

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
  // 2026-12-21: pictures (safe addresses only) and empty bullets the writer left are kept.
  expect(cleanRichText('<img src="https://example.org/a.png" alt="A" onerror="x()">')).toBe(
    '<img src="https://example.org/a.png" alt="A" loading="lazy">',
  );
  expect(cleanRichText('<img src="javascript:alert(1)">')).toBe("");
  expect(cleanRichText('<img src="data:image/png;base64,AAAA">')).toBe("");
  expect(cleanRichText("<h3>Purpose</h3><ul><li><br></li></ul>")).toBe("<h3>Purpose</h3><ul><li><br></li></ul>");
  expect(cleanRichText("<ul><li> </li></ul>")).toBe("");
});

test("3.4: a member's change waits for the parent circle; the circle page no longer shows it", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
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

  // The retired section is gone from the page; About this circle is there instead.
  await page.goto("/stewards/circles/knowledge-building");
  await expect(page.locator("#aims-domain")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Propose a change" })).toHaveCount(0);
  await expect(page.locator("#about")).toContainText("About this circle");
});

test("3.4: only members propose; only the parent circle's named roles or admins approve", async ({ page }) => {
  // Owen isn't in Knowledge Building.
  await signIn(page, "owen@demo.weall.local");
  expect((await propose(page, 2, "<p>a</p>", "<p>b</p>")).status()).toBe(403);
  expect((await review(page, "approve", kbVersionId)).status()).toBe(403);

  // Noah leads Knowledge Building itself, but approval belongs to the parent (Central Circle).
  await signIn(page, "noah@demo.weall.local");
  expect((await review(page, "approve", kbVersionId)).status()).toBe(403);
});

test("3.4: the parent circle's Leader approves a waiting change", async ({ page }) => {
  await signIn(page, "jonas@demo.weall.local");
  const res = await propose(page, 4, "<p>Collect open tools.</p>", "<p>The open tools list.</p>");
  const json = await res.json();
  expect(json.status).toBe("pending");

  await signIn(page, "noah@demo.weall.local");
  expect((await review(page, "approve", json.id)).status()).toBe(200);
  // Approving it twice is refused.
  expect((await review(page, "approve", json.id)).status()).toBe(409);
});

test("3.4: an admin approves Knowledge Building's change", async ({ page }) => {
  await signIn(page, "admin@weallcanada.local");
  expect((await review(page, "approve", kbVersionId)).status()).toBe(200);
});

test("3.4, Q3.6: an approver's own change goes live straight away", async ({ page }) => {
  // Amara is Delegate of Knowledge Building, the parent of Liberating Tools, and a member there.
  await signIn(page, "amara@demo.weall.local");
  const res = await propose(page, 4, "<p>Find and share free tools.</p>", "<p>The tools list.</p>");
  expect(res.status()).toBe(200);
  expect((await res.json()).status).toBe("approved");
});

test("3.4: a declined change can't be approved afterwards", async ({ page }) => {
  await signIn(page, "fatima@demo.weall.local");
  const res = await propose(page, 3, "<p>Fatima's aims</p>", "<p>Fatima's domain</p>");
  expect(res.status()).toBe(200);
  policyVersionId = (await res.json()).id;

  await signIn(page, "admin@weallcanada.local");
  expect((await review(page, "decline", policyVersionId, "Let's talk at the next meeting first.")).status()).toBe(200);
  expect((await review(page, "approve", policyVersionId)).status()).toBe(409);
});

test("3.5: About this circle comes first, above the widgets; it's in On this page", async ({ page }) => {
  await signIn(page, "alex@weallcanada.local");
  await page.goto("/stewards/circles/knowledge-building");
  const ids = await page
    .locator(".circle-main > *")
    .evaluateAll((els) => els.map((el) => el.id || el.className));
  expect(ids[0]).toBe("about");
  expect(ids.length).toBeGreaterThan(1);
  const toc = page.getByRole("navigation", { name: "On this page" });
  await expect(toc.getByRole("link", { name: "About this circle" })).toHaveAttribute("href", "#about");
  await expect(toc.locator("li").first()).toHaveText("About this circle");
});
