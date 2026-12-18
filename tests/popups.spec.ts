import "./sample-data";
import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Every pop-up must use the shared frame (src/styles/popup.css) and keep
// real space between its content and its edges.

const MIN_PADDING_PX = 16;

const PAGES = [
  "/stewards/circles",
  "/stewards/circles/central",
  "/stewards/circles/knowledge-building",
  "/stewards/directory",
  "/stewards/profile",
  "/stewards/email/campaigns",
];

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.4.${process.pid % 250}.${++visitor}` });

test("every pop-up has space between its content and its edges", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "admin@weallcanada.local", password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);

  // Also check one Commons resource page (it has a delete pop-up).
  await page.goto("/stewards/commons");
  const resourceHref = await page
    .locator('a[href^="/stewards/commons/"]')
    .evaluateAll((links) =>
      links.map((a) => a.getAttribute("href") ?? "").find((h) => /^\/stewards\/commons\/\d+$/.test(h)),
    );
  const pages = resourceHref ? [...PAGES, resourceHref] : PAGES;

  let checked = 0;
  for (const path of pages) {
    await page.goto(path);
    const dialogs = await page.locator("dialog").evaluateAll((els) =>
      els.map((d) => {
        const s = getComputedStyle(d);
        return {
          name: d.id || d.className,
          usesFrame: d.classList.contains("popup"),
          padding: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat),
        };
      }),
    );
    for (const d of dialogs) {
      expect(d.usesFrame, `${path}: pop-up "${d.name}" should use class="popup"`).toBe(true);
      expect(
        Math.min(...d.padding),
        `${path}: pop-up "${d.name}" has too little space around its content (${d.padding.join("/")} px)`,
      ).toBeGreaterThanOrEqual(MIN_PADDING_PX);
      checked++;
    }
  }
  expect(checked).toBeGreaterThanOrEqual(8);
});

test("every spacing size used in the site exists", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(astro|css|ts)$/.test(name)) files.push(full);
    }
  };
  walk("src");

  const tokens = readFileSync("src/styles/tokens.css", "utf8");
  const defined = new Set([...tokens.matchAll(/(--space-\d+)\s*:/g)].map((m) => m[1]));

  const missing: string[] = [];
  for (const file of files) {
    for (const m of readFileSync(file, "utf8").matchAll(/var\((--space-\d+)\)/g)) {
      if (!defined.has(m[1])) missing.push(`${file}: ${m[1]}`);
    }
  }
  expect(missing, "These spacing sizes are used but not defined in tokens.css").toEqual([]);
});
