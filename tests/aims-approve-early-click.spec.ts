import "./sample-data";
import { expect, test } from "@playwright/test";

// Bug fix (found while building Roadmap Phase 8a): clicking "Approve" on a waiting Purpose/Aim &
// Domain change before the page's scripts had loaded just reloaded the page (adding ?note= to the
// address) and left the change waiting.
//
// 2026-12-21 (client revisions): the Purpose/Aim & Domain section (and its Approve button) is
// retired from circle pages. What's left to guard: approving still works through its API, and the
// circle page's details and About this circle (with its draft label) show even before the page's
// scripts load, so nothing on them depends on a script.
//
// Sample data: Alex is a plain member of Central Circle; admins approve Central's changes (Q3.2).

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.11.${process.pid % 250}.${++visitor}` });

async function signIn(page: any, email: string) {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
}

test("Approving still works, and the circle details show even when the page's scripts haven't loaded", async ({ page }) => {
  const stamp = Date.now();
  await signIn(page, "alex@weallcanada.local");
  const res = await page.request.post("/api/circles/aims-domain", {
    data: { action: "propose", circleId: 1, aims: `<p>Early click aims ${stamp}</p>`, domain: "<p>Early click domain</p>" },
  });
  const json = await res.json();
  expect(json.status).toBe("pending");

  await signIn(page, "admin@weallcanada.local");
  const approved = await page.request.post("/api/circles/aims-domain", { data: { action: "approve", versionId: json.id } });
  expect(approved.status()).toBe(200);

  // Never deliver the page's bundled scripts, as if they were still loading.
  await page.route(/\/_astro\/.*\.js(\?.*)?$/, (route: any) => route.abort());
  await page.goto("/stewards/circles/central");
  await expect(page.locator("#aims-domain")).toHaveCount(0);
  await expect(page.locator("[data-circle-details] h1")).toHaveText("Central Circle");
  await expect(page.locator("#about")).toContainText("About this circle");
  expect(page.url()).not.toContain("note=");
});
