import "./sample-data";
import { expect, test } from "@playwright/test";
import { DASHBOARD_PANELS, normalizeDashboardLayout } from "../src/lib/dashboard-panels";
import { groupNewMembers } from "../src/lib/new-members";
import { PODS_ENABLED } from "../src/lib/features";

// Revisions of 2026-12-21, Part 1 (dashboard): one Updates feed, new members in 2-day cards,
// Assigned items you can act on in place, "Your panels" in Customize, Pods hidden.

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.31.${process.pid % 250}.${++visitor}` });
const KNOWLEDGE_BUILDING = 2;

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
  (await request.get(path, { headers: { cookie } })).text();

test("Updates: saved layouts with Alliance updates and Circle updates switch to the one Updates panel", () => {
  expect(DASHBOARD_PANELS.map((p) => p.key)).toContain("updates");
  expect(DASHBOARD_PANELS.map((p) => p.key)).not.toContain("alliance");
  expect(DASHBOARD_PANELS.map((p) => p.key)).not.toContain("circles");

  // Both showing: one Updates panel where Alliance updates was.
  const both = normalizeDashboardLayout([
    { key: "assigned", size: "wide", hidden: false },
    { key: "alliance", size: "narrow", hidden: false },
    { key: "events", size: "narrow", hidden: false },
    { key: "circles", size: "wide", hidden: false },
  ]);
  expect(both.filter((p) => !p.hidden).map((p) => p.key)).toEqual(["assigned", "updates", "events"]);
  expect(both.filter((p) => p.key === "updates")).toHaveLength(1);

  // Only Circle updates was showing: Updates still shows.
  const onlyCircles = normalizeDashboardLayout([
    { key: "alliance", size: "narrow", hidden: true },
    { key: "circles", size: "narrow", hidden: false },
  ]);
  expect(onlyCircles.find((p) => p.key === "updates")?.hidden).toBe(false);

  // Neither was showing: Updates stays hidden.
  const neither = normalizeDashboardLayout([
    { key: "alliance", size: "narrow", hidden: true },
    { key: "circles", size: "narrow", hidden: true },
  ]);
  expect(neither.find((p) => p.key === "updates")?.hidden).toBe(true);
});

test("New members: one card per 2 days, newest first", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const people = [
    { name: "A", created_at: "2026-12-21T09:00:00Z" }, // today
    { name: "B", created_at: "2026-12-20T13:00:00Z" }, // within 2 days
    { name: "C", created_at: "2026-12-19T11:00:00Z" }, // 2–4 days ago
    { name: "D", created_at: "2026-12-12T12:00:00Z" }, // 8–10 days ago
  ];
  const groups = groupNewMembers(people, now);
  expect(groups.map((g) => g.map((p) => p.name))).toEqual([["A", "B"], ["C"], ["D"]]);
});

test("Dashboard: Updates panel by default, and no Pods card or pods link while Pods are hidden", async ({ request }) => {
  const theo = await login(request, "theo@demo.weall.local");
  expect((await request.post("/api/dashboard-layout", { headers: json(theo), data: { reset: true } })).status()).toBe(200);
  const dash = await getPage(request, theo, "/stewards/dashboard");
  expect(dash).toContain('data-panel="updates"');
  expect(dash).not.toContain('data-panel="alliance"');
  expect(dash).not.toContain('data-panel="circles"');
  if (!PODS_ENABLED) {
    expect(dash).not.toContain("data-pod-approvals");
    expect(dash).not.toContain("stewards and pods");
  }
});

test("Customize: 'Your panels' lists what's on the dashboard; Remove and drag reorder save", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "sage@demo.weall.local", password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  await page.request.post("/api/dashboard-layout", { headers: asVisitor(), data: { reset: true } });
  await page.goto("/stewards/dashboard?customize=1");

  const mine = page.locator("[data-dash-mine] [data-mine-item]");
  await expect(mine).toHaveCount(3);
  await expect(mine.nth(0)).toHaveAttribute("data-mine-item", "assigned");

  // Drag Upcoming events above Assigned items.
  await page.locator('[data-mine-item="events"]').dragTo(page.locator('[data-mine-item="assigned"]'));
  await expect(page.locator("[data-dash-status]")).toHaveText("Saved.");
  await expect(mine.nth(0)).toHaveAttribute("data-mine-item", "events");
  await expect(page.locator("[data-dash-panels] [data-panel]").first()).toHaveAttribute("data-panel", "events");

  // Remove Updates: gone from the list and the dashboard, offered again under "Add a panel".
  await page.locator('[data-mine-item="updates"] [data-mine-act="remove"]').click();
  await expect(page.locator("[data-dash-status]")).toHaveText("Saved.");
  await expect(page.locator('[data-mine-item="updates"]')).toHaveCount(0);
  await expect(page.locator('[data-panel="updates"]')).toHaveCount(0);
  await expect(page.locator('[data-tray-item="updates"]')).toBeVisible();

  // It stays that way after a reload.
  await page.reload();
  await expect(page.locator("[data-dash-panels] [data-panel]").first()).toHaveAttribute("data-panel", "events");
  await expect(page.locator('[data-panel="updates"]')).toHaveCount(0);
  await page.request.post("/api/dashboard-layout", { headers: asVisitor(), data: { reset: true } });
});

test("Assigned items: an event waiting for approval can be expanded and approved from the dashboard", async ({ page, request }) => {
  const maya = await login(request, "maya@demo.weall.local");
  const title = `Dashboard approve ${Date.now()}`;
  const created = await request.post("/api/events", {
    headers: json(maya),
    data: {
      title,
      description: "Check the dashboard approve button",
      startsAt: "2027-04-10T17:00:00Z",
      endsAt: "2027-04-10T18:00:00Z",
      location: "Online",
      visibility: "stewards",
      eventType: "loose",
      subLabel: "tea_chat",
      circleId: KNOWLEDGE_BUILDING,
    },
  });
  expect(created.status()).toBe(201);
  const event = await created.json();
  expect(event.status).toBe("pending");

  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "admin@weallcanada.local", password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  await page.request.post("/api/dashboard-layout", { headers: asVisitor(), data: { reset: true } });
  await page.goto("/stewards/dashboard");

  const row = page.locator("[data-assigned-item]", { hasText: title });
  await expect(row.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Reject" })).toBeVisible();

  // Expand shows the details in a pop-up, with the same buttons.
  await row.getByRole("button", { name: "Expand" }).click();
  const dialog = page.locator("[data-assigned-dialog]");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Check the dashboard approve button");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Approved ✓");

  // It really was approved.
  const again = await request.post("/api/events/review", {
    headers: json(await login(request, "admin@weallcanada.local")),
    data: { eventId: event.id, decision: "approved" },
  });
  expect([200, 409]).toContain(again.status());
  await page.reload();
  await expect(page.locator("[data-assigned-item]", { hasText: title })).toHaveCount(0);
});

test("Assigned items: only sensible buttons (a poll has Answer, not Approve/Reject/Expand)", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const dash = await getPage(request, admin, "/stewards/dashboard");
  for (const match of dash.matchAll(/<li[^>]*data-assigned-poll="\d+"[^>]*>([\s\S]*?)<\/li>/g)) {
    expect(match[1]).toContain("Answer");
    expect(match[1]).not.toContain("data-assigned-endpoint");
    expect(match[1]).not.toContain("data-assigned-expand");
  }
});
