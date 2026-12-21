import "./sample-data";
import { expect, test } from "@playwright/test";

// Bug fix (found while building Roadmap Phase 8a): clicking "Approve" on a waiting Purpose/Aim &
// Domain change before the page's scripts had loaded just reloaded the page (adding ?note= to the
// address) and left the change waiting. Seen as the intermittent failure of the Phase 3b approval
// test. The Approve / Decline form now works as soon as it appears.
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

test("Approve works even when the page's other scripts haven't loaded", async ({ page }) => {
  const stamp = Date.now();
  await signIn(page, "alex@weallcanada.local");
  const res = await page.request.post("/api/circles/aims-domain", {
    data: { action: "propose", circleId: 1, aims: `<p>Early click aims ${stamp}</p>`, domain: "<p>Early click domain</p>" },
  });
  expect((await res.json()).status).toBe("pending");

  await signIn(page, "admin@weallcanada.local");
  // Never deliver the page's bundled scripts, as if they were still loading.
  await page.route(/\/_astro\/.*\.js(\?.*)?$/, (route: any) => route.abort());
  await page.goto("/stewards/circles/central#aims-domain");
  const section = page.locator("#aims-domain");
  await expect(section.locator("[data-ad-pending]")).toContainText(`Early click aims ${stamp}`);
  await section.getByRole("button", { name: "Approve" }).click();
  await expect(section.locator("[data-ad-approved]")).toContainText(`Early click aims ${stamp}`);
  await expect(section.locator("[data-ad-pending]")).toHaveCount(0);
  expect(page.url()).not.toContain("note=");
});
