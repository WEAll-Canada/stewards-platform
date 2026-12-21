import "./sample-data";
import { expect, test } from "@playwright/test";
import { PODS_ENABLED } from "../src/lib/features";

// Roadmap Phase 5b (src/docs/ROADMAP.md): pods (5.4, Q5.3, Q5.4, Q5.7) and the pod filter (5.8).
//
// Sample data (seed/0028_pods.sql): pod 1 "Doughnut economics reading group" is approved and open;
// Maya (100) started it, Elena (102) and Noah (103) joined; it has meeting 521 (approved) and 522
// (Elena's, waiting for Maya). Pod 2 is Theo's (116), waiting for an admin. Pod 3 ended 2026-11-30.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.9.${process.pid % 250}.${++visitor}` });
const DOUGHNUT_POD = 1;
const CLOSED_POD = 3;

async function login(request: any, email: string): Promise<string> {
  const res = await request.post("/api/login", {
    headers: asVisitor(),
    data: { email, password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  return (res.headers()["set-cookie"] ?? "").split(";")[0];
}
const json = (cookie: string) => ({ cookie, "Content-Type": "application/json", ...asVisitor() });
const page = async (request: any, cookie: string, path: string) =>
  (await request.get(path, { headers: { cookie } })).text();
const pod = (request: any, cookie: string, data: Record<string, unknown>) =>
  request.post("/api/pods", { headers: json(cookie), data });

const meeting = {
  description: "Pod meeting",
  startsAt: "2027-03-16T18:00:00Z",
  endsAt: "2027-03-16T19:00:00Z",
  location: "Online",
  visibility: "stewards",
};

test("5.4/Q5.3: anyone starts a pod; it stays hidden until an admin approves it; then stewards join and leave", async ({
  request,
}) => {
  test.skip(!PODS_ENABLED, "Pods are hidden for now");
  const samir = await login(request, "samir@demo.weall.local");
  const name = `Wellbeing budgets pod ${Date.now()}`;

  const missing = await pod(request, samir, { action: "create", name, description: "" });
  expect(missing.status()).toBe(400);
  const pastEnd = await pod(request, samir, { action: "create", name, description: "x", endsOn: "2020-01-01" });
  expect(pastEnd.status()).toBe(400);

  const res = await pod(request, samir, { action: "create", name, description: "Comparing wellbeing budgets.", endsOn: "2027-09-30" });
  expect(res.status()).toBe(201);
  const created = await res.json();
  expect(created.status).toBe("pending");

  // Samir sees it (waiting); Theo doesn't, and can't join or approve it.
  const samirPage = await page(request, samir, "/stewards/events");
  expect(samirPage).toContain(name);
  expect(samirPage).toContain("Waiting for admin approval");
  const theo = await login(request, "theo@demo.weall.local");
  expect(await page(request, theo, "/stewards/events")).not.toContain(name);
  expect((await pod(request, theo, { action: "join", podId: created.id })).status()).toBe(404);
  expect((await pod(request, samir, { action: "review", podId: created.id, decision: "approved" })).status()).toBe(403);

  // The admin sees a count on the Pods tab and a line on the Dashboard, then approves it.
  const admin = await login(request, "admin@weallcanada.local");
  const adminPage = await page(request, admin, "/stewards/events");
  expect(adminPage).toContain("data-pending-pods");
  expect(adminPage).toContain(name);
  expect(await page(request, admin, "/stewards/dashboard")).toContain("data-pod-approvals");
  const ok = await pod(request, admin, { action: "review", podId: created.id, decision: "approved" });
  expect(ok.status()).toBe(200);
  expect((await pod(request, admin, { action: "review", podId: created.id, decision: "declined" })).status()).toBe(409);

  // Now Theo sees it, joins and leaves.
  expect(await page(request, theo, "/stewards/events")).toContain(name);
  expect((await pod(request, theo, { action: "join", podId: created.id })).status()).toBe(200);
  expect(await page(request, theo, "/stewards/events")).toContain("2 members");
  expect((await pod(request, theo, { action: "leave", podId: created.id })).status()).toBe(200);

  // A pod past its end date is closed: nobody can join it.
  const closed = await pod(request, theo, { action: "join", podId: CLOSED_POD });
  expect(closed.status()).toBe(409);
});

test("5.4/Q5.7: pod meetings are Loose meetings anyone can add; the starter or an admin approves them", async ({
  request,
}) => {
  test.skip(!PODS_ENABLED, "Pods are hidden for now");
  // Q5.8: anyone can add a meeting, even outside the pod (Theo isn't in it); it waits for approval.
  const theo = await login(request, "theo@demo.weall.local");
  const outsider = await request.post("/api/events", {
    headers: json(theo),
    data: { ...meeting, title: `Theo's pod idea ${Date.now()}`, eventType: "loose", podId: DOUGHNUT_POD },
  });
  expect(outsider.status()).toBe(201);
  expect((await outsider.json()).status).toBe("pending");
  // Closed pods take no new meetings.
  const admin = await login(request, "admin@weallcanada.local");
  const closed = await request.post("/api/events", {
    headers: json(admin),
    data: { ...meeting, title: "Too late", eventType: "loose", podId: CLOSED_POD },
  });
  expect(closed.status()).toBe(409);

  // Noah (a member, not the starter): his meeting waits, and is a Loose meeting whatever he sent.
  const noah = await login(request, "noah@demo.weall.local");
  const title = `Doughnut chapter ${Date.now()}`;
  const res = await request.post("/api/events", {
    headers: json(noah),
    data: { ...meeting, title, eventType: "internal", podId: DOUGHNUT_POD },
  });
  expect(res.status()).toBe(201);
  const created = await res.json();
  expect(created.status).toBe("pending");
  expect(await page(request, theo, "/stewards/events")).not.toContain(title);

  // Elena (another member) can't approve it; Maya (the starter) sees it in her queue and approves.
  const elena = await login(request, "elena@demo.weall.local");
  const denied = await request.post("/api/events/review", { headers: json(elena), data: { eventId: created.id, decision: "approved" } });
  expect(denied.status()).toBe(403);
  const maya = await login(request, "maya@demo.weall.local");
  const mayaPage = await page(request, maya, "/stewards/events");
  expect(mayaPage).toContain("Waiting for your approval");
  expect(mayaPage).toContain(title);
  const ok = await request.post("/api/events/review", { headers: json(maya), data: { eventId: created.id, decision: "approved" } });
  expect(ok.status()).toBe(200);

  // Everyone sees it now, as a Loose meeting tagged with the pod; the Pod filter appears.
  const theoPage = await page(request, theo, "/stewards/events");
  expect(theoPage).toContain(title);
  expect(theoPage).toContain("Pod: Doughnut economics reading group");
  expect(theoPage).toContain(`data-pod="${DOUGHNUT_POD}"`);
  expect(theoPage).toMatch(/<select name="pod"/);

  // The starter's own pod meetings go up straight away.
  const own = await request.post("/api/events", {
    headers: json(maya),
    data: { ...meeting, title: `Maya's pod session ${Date.now()}`, eventType: "loose", podId: DOUGHNUT_POD },
  });
  expect(own.status()).toBe(201);
  expect((await own.json()).status).toBe("approved");
});

test("5.4/Q5.4: an admin turns a pod into a circle; its members join and the pod closes", async ({ request }) => {
  test.skip(!PODS_ENABLED, "Pods are hidden for now");
  const elena = await login(request, "elena@demo.weall.local");
  const name = `Food co-op pod ${Date.now()}`;
  const created = await (await pod(request, elena, { action: "create", name, description: "Food co-ops." })).json();
  const admin = await login(request, "admin@weallcanada.local");
  await pod(request, admin, { action: "review", podId: created.id, decision: "approved" });
  const theo = await login(request, "theo@demo.weall.local");
  await pod(request, theo, { action: "join", podId: created.id });

  // Only admins; the Leader must be a pod member.
  const convert = { action: "convert", podId: created.id, name, description: "", parentId: null };
  expect((await pod(request, elena, { ...convert, leaderId: 102, colorToken: "x" })).status()).toBe(403);

  const adminPage = await page(request, admin, "/stewards/events");
  const select = adminPage.match(/<select[^>]*name="colorToken"[\s\S]*?<\/select>/)?.[0] ?? "";
  const colorToken = select.match(/<option[^>]*value="([^"]+)"/)?.[1];
  expect(colorToken).toBeTruthy();
  expect((await pod(request, admin, { ...convert, leaderId: 101, colorToken })).status()).toBe(400);

  const res = await pod(request, admin, { ...convert, leaderId: 102, colorToken });
  expect(res.status()).toBe(200);
  const circle = await res.json();

  // Elena leads the new circle and Theo is a member; it waits for setup like any new circle.
  const circlePage = await page(request, admin, `/stewards/circles/${circle.slug}`);
  expect(circlePage).toContain("Elena Rossi");
  expect(circlePage).toContain("Theo");

  // The pod shows the new circle and is closed.
  const eventsPage = await page(request, theo, "/stewards/events");
  expect(eventsPage).toContain(`/stewards/circles/${circle.slug}`);
  expect((await pod(request, admin, { ...convert, leaderId: 102, colorToken })).status()).toBe(400);
  const samir = await login(request, "samir@demo.weall.local");
  expect((await pod(request, samir, { action: "join", podId: created.id })).status()).toBe(409);
});
