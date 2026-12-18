import "./sample-data";
import { expect, test } from "@playwright/test";
import { parseTags, scanMeetingNotes } from "../src/lib/commons";

test("meeting-notes scanner picks up tagged lines and ignores the rest", () => {
  const found = scanMeetingNotes(`
    Check-in round
    - Decision: Meet monthly
    * Term: Consent — no reasoned objection
    1. Output: Onboarding guide v2
    Resource: Doughnut primer https://example.com/doughnut
    Decision: Meet monthly
  `);
  expect(found).toEqual([
    { type: "update", target: "tor_decisions", title: "Decision: Meet monthly", body: "Decision: Meet monthly" },
    { type: "update", target: "glossary_contacts", title: "Term: Consent — no reasoned objection", body: "Term: Consent — no reasoned objection" },
    { type: "update", target: "outputs_archive", title: "Output: Onboarding guide v2", body: "Output: Onboarding guide v2" },
    { type: "new", title: "Doughnut primer", body: "Doughnut primer https://example.com/doughnut", url: "https://example.com/doughnut" },
  ]);
});

test("topics are trimmed and de-duplicated", () => {
  expect(parseTags("AI, governance | ai ,  , Sociocracy")).toEqual(["AI", "governance", "Sociocracy"]);
});
