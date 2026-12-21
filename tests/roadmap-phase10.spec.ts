import "./sample-data";
import { expect, test } from "@playwright/test";
import {
  DASHBOARD_PANELS,
  defaultDashboardLayout,
  normalizeDashboardLayout,
} from "../src/lib/dashboard-panels";

// Roadmap Phase 10 (src/docs/ROADMAP.md): dashboard panels that each steward can move, hide and
// make narrow or wide (10.1, Q10.2), the Assigned items panel (10.2, Q10.3) and the default set
// (Q10.1: Assigned items, Alliance updates, Upcoming events).
//
// Sample data: Iris (115) has a saved layout (seed/0036_dashboard_layouts.sql). Knowledge Building
// (circle 2): Noah (103) is Leader, Diego (113) a plain member. Sage (114) is used for layout
// changes here only, and put back to the standard layout at the end.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.21.${process.pid % 250}.${++visitor}` });
const stamp = `${Date.now()}-${process.pid}`;

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const getPage = async (request: any, cookie: string, path: string) =>
  (await request.get(path, { headers: { cookie }, maxRedirects: 0 })).text();
const post = (request: any, cookie: string, path: string, data: Record<string, unknown>) =>
  request.post(path, { headers: json(cookie), data });
/** The panels shown on a dashboard page, in order. */
const panelsOn = (html: string) => [...html.matchAll(/<section[^>]*data-panel="([a-z]+)"/g)].map((m) => m[1]);

test("10.1: layouts are cleaned up: unknown panels dropped, missing ones added hidden, bad sizes fixed", () => {
  const def = defaultDashboardLayout();
  expect(def.filter((p) => !p.hidden).map((p) => p.key)).toEqual(["assigned", "alliance", "events"]);
  expect(def).toHaveLength(DASHBOARD_PANELS.length);

  const cleaned = normalizeDashboardLayout([
    { key: "polls", size: "wide", hidden: false },
    { key: "nope", size: "wide", hidden: false },
    { key: "polls", size: "narrow", hidden: true }, // repeat: ignored
    { key: "events", size: "huge", hidden: false },
  ]);
  expect(cleaned[0]).toEqual({ key: "polls", size: "wide", hidden: false });
  expect(cleaned[1]).toEqual({ key: "events", size: "narrow", hidden: false });
  expect(cleaned.map((p) => p.key).sort()).toEqual(DASHBOARD_PANELS.map((p) => p.key).sort());
  // Panels that weren't in the saved list come back as they'd be by default.
  expect(cleaned.find((p) => p.key === "assigned")).toEqual({ key: "assigned", size: "wide", hidden: false });
  expect(cleaned.find((p) => p.key === "forums")?.hidden).toBe(true);
  expect(normalizeDashboardLayout("not json")).toEqual(def);
});

test("Q10.1: a steward with no saved layout sees Assigned items, Alliance updates and Upcoming events", async ({ request }) => {
  const theo = await login(request, "theo@demo.weall.local");
  const dash = await getPage(request, theo, "/stewards/dashboard");
  expect(panelsOn(dash)).toEqual(["assigned", "alliance", "events"]);
  expect(dash).toContain("Customize dashboard");
  // Iris's saved layout (seed) is used for her.
  const iris = await login(request, "iris@demo.weall.local");
  const irisDash = await getPage(request, iris, "/stewards/dashboard");
  expect(panelsOn(irisDash)).toEqual(["messages", "assigned", "events", "forums", "polls"]);
  expect(irisDash).toMatch(/class="[^"]*dpanel--wide[^"]*"[^>]*data-panel="messages"/);
});

test("10.1/Q10.2: a steward moves, resizes, hides and adds panels; it saves for them only; reset brings back the standard", async ({ request }) => {
  const anon = await request.post("/api/dashboard-layout", { headers: { "Content-Type": "application/json", ...asVisitor() }, data: { reset: true } });
  expect(anon.status()).toBe(401);

  const sage = await login(request, "sage@demo.weall.local");
  expect((await post(request, sage, "/api/dashboard-layout", { panels: "nope" })).status()).toBe(400);

  const res = await post(request, sage, "/api/dashboard-layout", {
    panels: [
      { key: "events", size: "wide", hidden: false },
      { key: "forums", size: "narrow", hidden: false },
      { key: "assigned", size: "narrow", hidden: false },
      { key: "alliance", size: "narrow", hidden: true },
    ],
  });
  expect(res.status()).toBe(200);
  const saved = await res.json();
  expect(saved.panels).toHaveLength(DASHBOARD_PANELS.length);

  const dash = await getPage(request, sage, "/stewards/dashboard");
  expect(panelsOn(dash)).toEqual(["events", "forums", "assigned"]);
  expect(dash).toMatch(/class="[^"]*dpanel--wide[^"]*"[^>]*data-panel="events"/);
  expect(dash).toContain("All forums");
  // The hidden panel is offered in "Add a panel".
  expect(dash).toMatch(/data-tray-item="alliance"(?! hidden)/);

  // Someone else's dashboard is untouched.
  const theo = await login(request, "theo@demo.weall.local");
  expect(panelsOn(await getPage(request, theo, "/stewards/dashboard"))).toEqual(["assigned", "alliance", "events"]);

  // Reset.
  expect((await post(request, sage, "/api/dashboard-layout", { reset: true })).status()).toBe(200);
  expect(panelsOn(await getPage(request, sage, "/stewards/dashboard"))).toEqual(["assigned", "alliance", "events"]);
});

test("10.2: a poll waits in Assigned items (and the Polls panel) until it's answered", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const question = `Dashboard poll ${stamp}?`;
  const created = await (
    await post(request, noah, "/api/polls", {
      action: "create",
      meetingNoteId: 1,
      question,
      kind: "single",
      options: ["Yes", "No"],
      anonymous: false,
      audience: "people",
      peopleIds: [114],
    })
  ).json();
  expect(created.id).toBeTruthy();

  const sage = await login(request, "sage@demo.weall.local");
  expect((await post(request, sage, "/api/dashboard-layout", {
    panels: [
      { key: "assigned", size: "wide", hidden: false },
      { key: "polls", size: "narrow", hidden: false },
    ],
  })).status()).toBe(200);
  const before = await getPage(request, sage, "/stewards/dashboard");
  expect(before).toContain(`data-assigned-poll="${created.id}"`);
  expect(before).toMatch(new RegExp(`data-polls-panel[\\s\\S]*?/stewards/polls/${created.id}`));

  const poll = await getPage(request, sage, `/stewards/polls/${created.id}`);
  const optionId = Number(poll.match(/name="option" value="(\d+)"/)?.[1]);
  expect(optionId).toBeGreaterThan(0);
  expect((await post(request, sage, "/api/polls", { action: "answer", id: created.id, optionIds: [optionId] })).status()).toBe(200);
  const after = await getPage(request, sage, "/stewards/dashboard");
  expect(after).not.toContain(`data-assigned-poll="${created.id}"`);

  expect((await post(request, sage, "/api/dashboard-layout", { reset: true })).status()).toBe(200);
});

test("10.2: a plain member's agenda suggestion waits for the circle's named roles, not for other members", async ({ request }) => {
  const diego = await login(request, "diego@demo.weall.local");
  const title = `Dashboard agenda idea ${stamp}`;
  const res = await post(request, diego, "/api/circles/agenda", {
    action: "add", circleId: 2, title, details: "", important: false, urgent: false,
  });
  expect(res.status()).toBe(200);

  const noah = await login(request, "noah@demo.weall.local");
  const noahDash = await getPage(request, noah, "/stewards/dashboard");
  expect(noahDash).toContain("data-assigned-agenda");
  expect(noahDash).toContain("/stewards/circles/knowledge-building/agenda");

  // Diego (who suggested it, no named role) has nothing to approve.
  expect(await getPage(request, diego, "/stewards/dashboard")).not.toContain("data-assigned-agenda");
});

test("Q10.2 fix: two narrow panels sit side by side on a medium-width screen, and one column on a phone", async ({ page }) => {
  // Bug: below 840px wide every panel took the whole row, so "Narrow" seemed to do nothing.
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "theo@demo.weall.local", password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  await page.setViewportSize({ width: 780, height: 900 });
  await page.goto("/stewards/dashboard");
  const alliance = (await page.locator('[data-panel="alliance"]').boundingBox())!;
  const events = (await page.locator('[data-panel="events"]').boundingBox())!;
  expect(Math.abs(alliance.y - events.y)).toBeLessThan(2);
  expect(events.x).toBeGreaterThan(alliance.x + alliance.width - 1);

  await page.setViewportSize({ width: 390, height: 900 });
  const allianceP = (await page.locator('[data-panel="alliance"]').boundingBox())!;
  const eventsP = (await page.locator('[data-panel="events"]').boundingBox())!;
  expect(eventsP.y).toBeGreaterThan(allianceP.y + allianceP.height - 1);
});

test("dashboard names each of the steward's circles beside its icon", async ({ request }) => {
  const noah = await login(request, "noah@demo.weall.local");
  const dash = await getPage(request, noah, "/stewards/dashboard");
  expect(dash).toMatch(/aria-label="Your circles"[\s\S]*?class="circle-bracelet__name"[^>]*>Knowledge Building</);
});
