/** Interest matching helpers for “Who is interested in X?” */

import { INTERESTS } from "./survey";

export type MatchCandidate = {
  id: number;
  display_name: string;
  bio: string;
  location: string;
  partner_org: string;
  regions: string;
  sector: string;
  interests: string;
  interest_other: string;
  about: string;
  avatar_url: string;
};

export type MatchHit = MatchCandidate & {
  score: number;
  reasons: string[];
  shared_interests: string[];
  matched_tags: string[];
};

export function splitInterests(raw: string): string[] {
  return (raw || "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeQuery(q: string): string {
  return q.trim().replace(/\s+/g, " ").slice(0, 80);
}

/** Suggest interest chips that contain the typed query (or popular defaults). */
export function suggestInterestChips(query: string, limit = 8): string[] {
  const q = normalizeQuery(query).toLowerCase();
  const pool = INTERESTS.filter((i) => i !== "Other");
  if (!q) return pool.slice(0, limit);
  return pool.filter((i) => i.toLowerCase().includes(q)).slice(0, limit);
}

function includesLoose(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

export function scoreInterestMatch(
  candidate: MatchCandidate,
  query: string,
  viewerInterests: string[],
): MatchHit | null {
  const q = normalizeQuery(query);
  if (q.length < 2) return null;

  const tags = splitInterests(candidate.interests);
  const viewerSet = new Set(viewerInterests.map((i) => i.toLowerCase()));
  const shared = tags.filter((t) => viewerSet.has(t.toLowerCase()));
  const matchedTags: string[] = [];
  const reasons: string[] = [];
  let score = 0;

  for (const tag of tags) {
    if (tag.toLowerCase() === q.toLowerCase()) {
      score += 100;
      matchedTags.push(tag);
      reasons.push(`Listed interest: ${tag}`);
    } else if (includesLoose(tag, q) || includesLoose(q, tag)) {
      score += 70;
      matchedTags.push(tag);
      reasons.push(`Related interest: ${tag}`);
    }
  }

  if (includesLoose(candidate.interest_other, q)) {
    score += 80;
    reasons.push("Mentioned in other interests");
  }
  if (includesLoose(candidate.about, q) || includesLoose(candidate.bio, q)) {
    score += 40;
    reasons.push("Mentioned in bio");
  }
  if (includesLoose(candidate.sector, q) || includesLoose(candidate.partner_org, q)) {
    score += 20;
    reasons.push("Sector / organization match");
  }

  if (shared.length) {
    score += shared.length * 10;
    reasons.push(`Shares ${shared.length} interest${shared.length === 1 ? "" : "s"} with you`);
  }

  if (score <= 0) return null;

  return {
    ...candidate,
    score,
    reasons: [...new Set(reasons)].slice(0, 4),
    shared_interests: shared,
    matched_tags: [...new Set(matchedTags)],
  };
}

export function rankInterestMatches(
  candidates: MatchCandidate[],
  query: string,
  viewerId: number,
  viewerInterests: string[],
): MatchHit[] {
  const hits: MatchHit[] = [];
  for (const c of candidates) {
    if (c.id === viewerId) continue;
    const hit = scoreInterestMatch(c, query, viewerInterests);
    if (hit) hits.push(hit);
  }
  hits.sort((a, b) => b.score - a.score || a.display_name.localeCompare(b.display_name));
  return hits;
}

export function detectSampleSearchMode(query: string): "similar" | "different" | null {
  const q = normalizeQuery(query).toLowerCase();
  if (!q) return null;
  if (q.includes("similar to me") || q === "most similar") return "similar";
  if (q.includes("different from me") || q === "most different") return "different";
  return null;
}

export function rankSimilarityMatches(
  candidates: MatchCandidate[],
  viewer: { id: number; interests: string[]; sector: string; regions: string },
  mode: "similar" | "different",
  limit = 12,
): MatchHit[] {
  const viewerSet = new Set(viewer.interests.map((i) => i.toLowerCase()));
  const viewerSector = (viewer.sector || "").trim().toLowerCase();
  const viewerRegion = (viewer.regions || "").trim().toLowerCase();
  const hits: MatchHit[] = [];

  for (const c of candidates) {
    if (c.id === viewer.id) continue;
    const tags = splitInterests(c.interests);
    const shared = tags.filter((t) => viewerSet.has(t.toLowerCase()));
    const sameSector = Boolean(viewerSector && c.sector && c.sector.trim().toLowerCase() === viewerSector);
    const sameRegion = Boolean(viewerRegion && c.regions && c.regions.trim().toLowerCase() === viewerRegion);
    const reasons: string[] = [];

    if (mode === "similar") {
      const score = shared.length * 30 + (sameSector ? 20 : 0) + (sameRegion ? 15 : 0);
      if (shared.length > 0) {
        reasons.push(`Shares ${shared.length} interest${shared.length === 1 ? "" : "s"} with you`);
      }
      if (sameSector) reasons.push(`Same sector: ${c.sector}`);
      if (sameRegion) reasons.push(`Same region: ${c.regions}`);
      if (score > 0) {
        hits.push({
          ...c,
          score,
          reasons,
          shared_interests: shared,
          matched_tags: shared,
        });
      }
    } else {
      const overlapPenalty = shared.length * 40 + (sameSector ? 25 : 0) + (sameRegion ? 20 : 0);
      const diversityBonus =
        Math.min(tags.length, 5) * 8 +
        (c.sector && !sameSector ? 15 : 0) +
        (c.regions && !sameRegion ? 15 : 0);
      const score = 100 + diversityBonus - overlapPenalty;
      reasons.push(
        shared.length === 0
          ? "No overlapping interests (fresh perspective)"
          : `Only ${shared.length} shared interest${shared.length === 1 ? "" : "s"}`,
      );
      if (c.sector && !sameSector) reasons.push(`Different sector: ${c.sector}`);
      if (c.regions && !sameRegion) reasons.push(`Different region: ${c.regions}`);
      hits.push({
        ...c,
        score,
        reasons,
        shared_interests: shared,
        matched_tags: [],
      });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.display_name.localeCompare(b.display_name));
  return hits.slice(0, limit);
}
