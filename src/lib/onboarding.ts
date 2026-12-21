// Roadmap 14.1 (Q14.3): the "Getting started" checklist at the top of the Dashboard.
// Pure helpers (no database), so they're easy to test. Facts come from getOnboardingFacts in db.ts.

export type OnboardingStepKey = "profile" | "settings" | "circles" | "pod" | "guide";

/** Steps recorded when a page is visited (stored in onboarding_steps). */
export const VISIT_STEPS = ["settings", "circles", "guide"] as const;
export type VisitStep = (typeof VISIT_STEPS)[number];

import { PODS_ENABLED } from "./features";

/** Stored when the steward hides the checklist. */
export const ONBOARDING_HIDDEN = "hidden";
/** Stored when the steward brings the checklist back, so it stops hiding itself. */
export const ONBOARDING_SHOWN = "shown";
/** After this many sign-ins the checklist hides itself (client request, 2026-12-21). */
export const ONBOARDING_MAX_LOGINS = 4;

export type OnboardingStep = {
  key: OnboardingStepKey;
  label: string;
  hint: string;
  href: string;
  done: boolean;
};

export type OnboardingFactsInput = {
  steps: Set<string>;
  hasPhoto: boolean;
  hasBio: boolean;
  hasInterests: boolean;
  inPod: boolean;
  inCircle: boolean;
  loginCount?: number;
};

export function onboardingSteps(f: OnboardingFactsInput): OnboardingStep[] {
  const missing: string[] = [];
  if (!f.hasPhoto) missing.push("a photo");
  if (!f.hasBio) missing.push("a few words about you");
  if (!f.hasInterests) missing.push("your interests");
  const steps: OnboardingStep[] = [
    {
      key: "profile",
      label: "Complete your profile",
      hint: missing.length ? `Add ${listWords(missing)} so other stewards can get to know you.` : "Photo, bio and interests are in.",
      href: "/stewards/profile",
      done: missing.length === 0,
    },
    {
      key: "settings",
      label: "Set your preferences",
      hint: "Choose whether you show in the directory, accept messages and get emails.",
      href: "/stewards/profile?tab=settings",
      done: f.steps.has("settings"),
    },
    {
      key: "circles",
      label: "Explore the circles",
      hint: "See what each circle works on and who's in it.",
      href: "/stewards/circles",
      done: f.steps.has("circles") || f.inCircle,
    },
    {
      key: "pod",
      label: "Join a pod",
      hint: "Pods are small, short-lived groups around a shared interest.",
      href: "/stewards/events#pods",
      done: f.inPod,
    },
    {
      key: "guide",
      label: "Read the joining guide",
      hint: "How stewards get invited into circles.",
      href: "/stewards/commons/how-to-join",
      done: f.steps.has("guide"),
    },
  ];
  // Pods are hidden for now, so "Join a pod" isn't a step.
  return PODS_ENABLED ? steps : steps.filter((s) => s.key !== "pod");
}

/**
 * Hidden when the steward hid it, or (unless they brought it back) once every step is done or
 * they've signed in ONBOARDING_MAX_LOGINS times.
 */
export function onboardingHidden(f: OnboardingFactsInput): boolean {
  if (f.steps.has(ONBOARDING_HIDDEN)) return true;
  if (f.steps.has(ONBOARDING_SHOWN)) return false;
  if ((f.loginCount ?? 0) >= ONBOARDING_MAX_LOGINS) return true;
  return onboardingSteps(f).every((s) => s.done);
}

/** "a photo", "a photo and your interests", "a photo, a bio and your interests" */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
