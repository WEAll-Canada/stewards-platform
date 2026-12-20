// Roadmap 14.1 (Q14.3): hide or show the Dashboard's "Getting started" checklist (each person's own).
import type { APIRoute } from "astro";
import { currentUser } from "../../lib/auth";
import { clearOnboardingStep, markOnboardingStep } from "../../lib/db";
import { ONBOARDING_HIDDEN } from "../../lib/onboarding";

export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  if (body.action === "hide") {
    await markOnboardingStep(user.id, ONBOARDING_HIDDEN);
  } else if (body.action === "show") {
    await clearOnboardingStep(user.id, ONBOARDING_HIDDEN);
  } else {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }
  return Response.json({ ok: true });
};
