import "./sample-data";
import { expect, request as playwrightRequest, test } from "@playwright/test";
import { onboardingHidden, onboardingSteps } from "../src/lib/onboarding";
import { PODS_ENABLED } from "../src/lib/features";
import { buddyInvite, suggestBuddies, suggestPods, type MatchCandidate } from "../src/lib/matching";

// Roadmap Phase 14 (src/docs/ROADMAP.md): the Dashboard's Getting started checklist (14.1, Q14.3),
// FAQ edit suggestions approved by admins (14.2, Q14.1, Q14.5) and "People you might like to meet"
// (14.3, Q14.4).
//
// Sample data: Samir (101) isn't in any pod. Pod 1 (Doughnut economics reading group) is open.
// Alex (3) has a waiting suggestion for FAQ 2 (seed/0037_onboarding_faq.sql). The admin's interests
// include Community Economics; Halifax Hub is a partner organization.

test.describe.configure({ mode: "serial" });

let visitor = 0;
const asVisitor = () => ({ "cf-connecting-ip": `10.24.${process.pid % 250}.${++visitor}` });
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
/** "1" (done) or "0" (to do) for a checklist step on a dashboard page. */
const stepState = (html: string, key: string) =>
  html.match(new RegExp(`data-onboarding-step="${key}"[^>]*data-done="([01])"`))?.[1];

// ---------------------------------------------------------------------------
// 14.1 Getting started checklist

test("14.1: checklist steps tick from the profile, visits, pods and circles", () => {
  const none = onboardingSteps({ steps: new Set(), hasPhoto: false, hasBio: true, hasInterests: false, inPod: false, inCircle: false });
  // "Join a pod" is only a step while Pods are switched on (features.ts).
  expect(none.map((s) => s.key)).toEqual(
    PODS_ENABLED ? ["profile", "settings", "circles", "pod", "guide"] : ["profile", "settings", "circles", "guide"],
  );
  expect(none.every((s) => !s.done)).toBe(true);
  expect(none[0].hint).toContain("a photo and your interests");

  const all = onboardingSteps({
    steps: new Set(["settings", "guide"]),
    hasPhoto: true,
    hasBio: true,
    hasInterests: true,
    inPod: true,
    inCircle: true, // being in a circle counts as having explored them
  });
  expect(all.every((s) => s.done)).toBe(true);
});

test("2026-12-21: the checklist hides itself once every step is done or after 4 sign-ins, unless brought back", () => {
  const facts = { steps: new Set<string>(), hasPhoto: false, hasBio: false, hasInterests: false, inPod: false, inCircle: false };
  expect(onboardingHidden({ ...facts, loginCount: 1 })).toBe(false);
  expect(onboardingHidden({ ...facts, loginCount: 3 })).toBe(false);
  expect(onboardingHidden({ ...facts, loginCount: 4 })).toBe(true);
  const allDone = { ...facts, steps: new Set(["settings", "guide"]), hasPhoto: true, hasBio: true, hasInterests: true, inPod: true, inCircle: true };
  expect(onboardingHidden({ ...allDone, loginCount: 1 })).toBe(true);
  // "Show the checklist again" wins over both; hiding wins over everything.
  expect(onboardingHidden({ ...allDone, steps: new Set(["settings", "guide", "shown"]), loginCount: 9 })).toBe(false);
  expect(onboardingHidden({ ...facts, steps: new Set(["hidden", "shown"]), loginCount: 0 })).toBe(true);
});

test("14.1, Q14.3: a steward's checklist ticks itself off as they go, and they can hide and show it", async ({ request, baseURL }) => {
  const samir = await login(request, "samir@demo.weall.local");
  // Test accounts sign in many times, which hides the checklist by itself (4+ sign-ins), so bring
  // it back first; "show" keeps it until hidden again.
  expect((await post(request, samir, "/api/onboarding", { action: "show" })).status()).toBe(200);
  let dash = await getPage(request, samir, "/stewards/dashboard");
  expect(dash).toContain("data-onboarding");
  if (PODS_ENABLED) expect(stepState(dash, "pod")).toBe("0");
  expect(stepState(dash, "guide")).toBe("0");
  expect(stepState(dash, "settings")).toBe("0");

  // Reading the joining guide and opening Settings are recorded on visit.
  await getPage(request, samir, "/stewards/commons/how-to-join");
  await getPage(request, samir, "/stewards/profile?tab=settings");
  // Joining a pod ticks "Join a pod".
  if (PODS_ENABLED) expect((await post(request, samir, "/api/pods", { action: "join", podId: 1 })).status()).toBe(200);
  dash = await getPage(request, samir, "/stewards/dashboard");
  expect(stepState(dash, "guide")).toBe("1");
  expect(stepState(dash, "settings")).toBe("1");
  if (PODS_ENABLED) expect(stepState(dash, "pod")).toBe("1");

  // Hide it: gone from the Dashboard, with a way back in the Customize tray.
  expect((await post(request, samir, "/api/onboarding", { action: "hide" })).status()).toBe(200);
  dash = await getPage(request, samir, "/stewards/dashboard");
  expect(dash).not.toContain("data-onboarding-step");
  expect(dash).toContain('data-onboarding-act="show"');
  expect((await post(request, samir, "/api/onboarding", { action: "show" })).status()).toBe(200);
  expect(await getPage(request, samir, "/stewards/dashboard")).toContain("data-onboarding-step");

  // Hiding is per person: another steward still sees theirs.
  expect((await post(request, samir, "/api/onboarding", { action: "hide" })).status()).toBe(200);
  const leo = await login(request, "leo@demo.weall.local");
  expect((await post(request, leo, "/api/onboarding", { action: "show" })).status()).toBe(200);
  expect(await getPage(request, leo, "/stewards/dashboard")).toContain("data-onboarding-step");

  // Clean up.
  if (PODS_ENABLED) await post(request, samir, "/api/pods", { action: "leave", podId: 1 });
  await post(request, samir, "/api/onboarding", { action: "show" });
  const anon = await playwrightRequest.newContext({ baseURL });
  expect((await anon.post("/api/onboarding", { headers: asVisitor(), data: { action: "hide" } })).status()).toBe(401);
  await anon.dispose();
});

test("14.1 (Rebecca): the checklist is a timeline showing the next step first, with a toggle for all steps", async ({ page }) => {
  const res = await page.request.post("/api/login", {
    headers: asVisitor(),
    data: { email: "caleb@demo.weall.local", password: "local-admin-pass", turnstileToken: "test-token" },
  });
  expect(res.status()).toBe(200);
  // Bring the checklist back in case caleb's sign-ins already hid it (it hides after 4).
  expect((await page.request.post("/api/onboarding", { headers: asVisitor(), data: { action: "show" } })).status()).toBe(200);
  await page.goto("/stewards/dashboard");
  const timeline = page.locator("[data-onboarding-timeline]");
  await expect(timeline).toHaveAttribute("data-expanded", "false");
  // Only the next-up node shows, with a Go button.
  await expect(timeline.locator(".timeline__node:visible")).toHaveCount(1);
  await expect(timeline.locator(".timeline__node.is-next .timeline__go")).toBeVisible();
  await page.click("[data-timeline-toggle]");
  await expect(timeline).toHaveAttribute("data-expanded", "true");
  await expect(timeline.locator(".timeline__node:visible")).toHaveCount(PODS_ENABLED ? 5 : 4);
  // The choice is remembered on reload.
  await page.reload();
  await expect(timeline).toHaveAttribute("data-expanded", "true");
  await page.click("[data-timeline-toggle]");
  await expect(timeline.locator(".timeline__node:visible")).toHaveCount(1);
});

// ---------------------------------------------------------------------------
// 14.2 FAQ suggestions

test("Bug fix (14.2): a steward can no longer overwrite an existing FAQ answer directly", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const res = await post(request, alex, "/api/faq", { id: 1, question: "Hijacked?", answer: "Overwritten." });
  expect(res.status()).toBe(403);
  const faq = await getPage(request, alex, "/stewards/faq");
  expect(faq).toContain("How do I become a steward?");
  expect(faq).not.toContain("Overwritten.");
  // Asking a new question still works for stewards.
  expect((await post(request, alex, "/api/faq", { question: `New question ${stamp}?` })).status()).toBe(200);
});

test("14.2, Q14.1: a steward's suggested answer waits for an admin, who approves it", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  const admin = await login(request, "admin@weallcanada.local");
  const answer = `Apply on the Stewards Platform; an admin reviews your application (${stamp}).`;

  const res = await post(request, alex, "/api/faq", { action: "suggest", faqId: 1, answer, note: "Clearer wording" });
  expect(res.status()).toBe(200);
  const { id, live } = await res.json();
  expect(live).toBe(false);

  // The old answer stays up; Alex sees their suggestion is waiting.
  let page = await getPage(request, alex, "/stewards/faq");
  expect(page).toContain("An admin reviews and approves applications.");
  expect(page).toContain("data-faq-mine");
  expect(page).not.toContain(`data-faq-suggestion="${id}"`); // the review list is for admins

  // Plain stewards can't approve.
  expect((await post(request, alex, "/api/faq", { action: "review", suggestionId: id, decision: "approve" })).status()).toBe(403);

  // The admin sees it on the FAQ page and in Assigned items.
  expect(await getPage(request, admin, "/stewards/faq")).toContain(`data-faq-suggestion="${id}"`);
  expect(await getPage(request, admin, "/stewards/dashboard")).toContain("data-assigned-faq");

  expect((await post(request, admin, "/api/faq", { action: "review", suggestionId: id, decision: "approve" })).status()).toBe(200);
  page = await getPage(request, alex, "/stewards/faq");
  expect(page).toContain(answer);
  expect(page).not.toContain("An admin reviews and approves applications.");
  // Alex gets a bell notice; a second review is refused.
  expect(await getPage(request, alex, "/stewards/dashboard")).toMatch(/Notifications, \d+ unread/);
  expect((await post(request, admin, "/api/faq", { action: "review", suggestionId: id, decision: "decline" })).status()).toBe(409);
});

test("14.2: declined suggestions leave the answer alone; admins' own edits go live straight away", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const leo = await login(request, "leo@demo.weall.local");
  const res = await post(request, leo, "/api/faq", { action: "suggest", faqId: 3, answer: `Nobody (${stamp}).` });
  const { id } = await res.json();
  expect((await post(request, admin, "/api/faq", { action: "review", suggestionId: id, decision: "decline" })).status()).toBe(200);
  expect(await getPage(request, leo, "/stewards/faq")).not.toContain(`Nobody (${stamp}).`);

  const edit = await post(request, admin, "/api/faq", { action: "suggest", faqId: 3, answer: `Admins and circle leads (${stamp}).` });
  expect((await edit.json()).live).toBe(true);
  expect(await getPage(request, leo, "/stewards/faq")).toContain(`Admins and circle leads (${stamp}).`);
});

test("Q14.5: the Commons links to the FAQ", async ({ request }) => {
  const alex = await login(request, "alex@weallcanada.local");
  expect(await getPage(request, alex, "/stewards/commons")).toContain('href="/stewards/faq"');
});

// ---------------------------------------------------------------------------
// 14.3 People you might like to meet

const person = (id: number, name: string, interests: string, extra: Partial<MatchCandidate> = {}): MatchCandidate => ({
  id,
  display_name: name,
  bio: "",
  location: "",
  partner_org: "",
  regions: "",
  sector: "",
  interests,
  interest_other: "",
  about: "",
  avatar_url: "",
  ...extra,
});

test("14.3: buddy suggestions need a shared interest, most shared first, with a ready-made invite", () => {
  const viewer = { id: 1, interests: ["Climate", "Housing", "Food & Agriculture"], sector: "NGO", regions: "Ontario" };
  const got = suggestBuddies(
    [
      person(1, "Me", "Climate|Housing"),
      person(2, "Ana Lee", "Climate"),
      person(3, "Bo Chen", "Climate|Housing|Food & Agriculture"),
      person(4, "Cy Park", "Arts"),
    ],
    viewer,
  );
  expect(got.map((p) => p.display_name)).toEqual(["Bo Chen", "Ana Lee"]);
  expect(got[0].reasons[0]).toBe("You both care about Climate, Housing and Food & Agriculture");
  const invite = buddyInvite("Ana Lee", ["Climate"]);
  expect(invite).toMatch(/^Hi Ana,/);
  expect(invite).toContain("interested in Climate");
  expect(invite).toContain("buddy call");
});

test("14.3: pods are suggested when open, not joined, and matching an interest", () => {
  const base = { status: "approved", is_member: 0, ends_on: null, circle_id: null };
  const pods = [
    { ...base, id: 1, name: "Doughnut economics reading group", description: "" },
    { ...base, id: 2, name: "Housing co-ops", description: "", is_member: 1 },
    { ...base, id: 3, name: "Climate walks", description: "", ends_on: "2020-01-01" },
    { ...base, id: 4, name: "Food forests", description: "", status: "pending" },
    { ...base, id: 5, name: "Community garden", description: "Growing together" },
  ];
  const got = suggestPods(pods, ["Community Economics", "Housing", "Climate", "Food & Agriculture"], "2026-12-20");
  expect(got.map((p) => p.id)).toEqual([1]);
  expect(got[0].matched_interest).toBe("Community Economics");
});

test("14.3, Q14.4: Connect and the Dashboard panel suggest stewards (not organizations) and pods", async ({ request }) => {
  const admin = await login(request, "admin@weallcanada.local");
  const connect = await getPage(request, admin, "/stewards/connect");
  expect(connect).toContain('id="meet"');
  expect(connect).toMatch(/data-meet-person="\d+"/);
  expect(connect).toContain("data-buddy-invite");
  if (PODS_ENABLED) expect(connect).toContain('data-meet-pod="1"');
  else expect(connect).not.toContain("data-meet-pod");
  expect(connect).not.toContain("Halifax Hub");
  // Rebecca: it sits above the Connect tabs, so every Connect tab shows it.
  for (const path of ["/stewards/directory", "/stewards/network", "/stewards/messages", "/stewards/forums"]) {
    const html = await getPage(request, admin, path);
    expect(html, path).toContain('id="meet"');
    expect(html.indexOf('id="meet"'), path).toBeLessThan(html.indexOf('aria-label="Connect sections"'));
  }

  // The Dashboard panel starts hidden (Q10.1) and can be turned on.
  const sage = await login(request, "sage@demo.weall.local");
  let dash = await getPage(request, sage, "/stewards/dashboard");
  expect(dash).not.toContain('data-panel="meet"');
  expect(dash).toContain('data-dash-show="meet"');
  const layout = [
    { key: "assigned", size: "wide", hidden: false },
    { key: "meet", size: "narrow", hidden: false },
  ];
  expect((await post(request, sage, "/api/dashboard-layout", { panels: layout })).status()).toBe(200);
  dash = await getPage(request, sage, "/stewards/dashboard");
  expect(dash).toContain('data-panel="meet"');
  expect(dash).toContain("data-meet");
  await post(request, sage, "/api/dashboard-layout", { reset: true });
});
