// Shared welcome-survey options (language aligned with weallcanada.org/connect).
// Runtime lists preferably come from the database (admin-editable); these are fallbacks.

export const PROFILE_TYPES = [
  { value: "steward", label: "Steward (individual)" },
  { value: "partner", label: "Partner (organization)" },
] as const;

export const REGIONS = [
  "Canada (national)",
  "Alberta",
  "British Columbia",
  "Manitoba",
  "New Brunswick",
  "Newfoundland and Labrador",
  "Northwest Territories",
  "Nova Scotia",
  "Nunavut",
  "Ontario",
  "Prince Edward Island",
  "Quebec",
  "Saskatchewan",
  "Yukon",
  "International / Outside Canada",
] as const;

const REGION_ALIASES: Record<string, string> = {
  atlantic: "Nova Scotia",
  ns: "Nova Scotia",
  bc: "British Columbia",
  "b.c.": "British Columbia",
  on: "Ontario",
  "ont.": "Ontario",
  qc: "Quebec",
  "québec": "Quebec",
  ab: "Alberta",
  mb: "Manitoba",
  sk: "Saskatchewan",
  nb: "New Brunswick",
  nl: "Newfoundland and Labrador",
  pe: "Prince Edward Island",
  pei: "Prince Edward Island",
  yt: "Yukon",
  nt: "Northwest Territories",
  nwt: "Northwest Territories",
  nu: "Nunavut",
};

export function normalizeRegion(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  return REGION_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export const SECTORS = [
  "Academic",
  "Business/Enterprise",
  "Co-op",
  "Faith",
  "Government",
  "Investment Fund",
  "Labour",
  "Media",
  "Network",
  "NGO",
  "Philanthropy",
  "Other",
] as const;

export const INTERESTS = [
  "Basic Income",
  "Basic Needs",
  "Business",
  "Changemaking",
  "Climate",
  "Community Economics",
  "Democracy & Governance",
  "Education & Childcare",
  "Energy",
  "Finance",
  "Food & Agriculture",
  "Health",
  "Housing",
  "Indigenous Economies",
  "Justice & Equity",
  "Labour & Work",
  "Leadership",
  "Measurement & Goals",
  "Movements & Visions",
  "Nature",
  "Policy & Regulation",
  "Social Enterprise",
  "Sustainable Communities",
  "Systemic Innovation",
  "Technology",
  "Trade & Localization",
  "Transit",
  "Other",
] as const;

export const DEFAULT_CHARTER = {
  title: "Living Charter",
  body: "As a WeAll Canada steward I will act with care for people and planet, share learning openly, honour consent and privacy in the directory, and help the alliance stay purposeful, hospitable, and accountable.",
  version: "2026.1",
};

export const DEFAULT_ABOUT = {
  prompt: "What else would you like to share about yourself?",
  hint: "A free space to share as much or as little as you’d like — your work, keywords, or even a favourite poem.",
};

export type SurveyPayload = {
  profile_type: "steward" | "partner";
  contact_links: string;
  regions: string;
  map_address: string;
  sector: string;
  sector_other: string;
  interests: string[];
  interest_other: string;
  about: string;
  charter_agreed: boolean;
};

export function withFallbackLabels(dbLabels: string[], fallback: readonly string[]): string[] {
  return dbLabels.length > 0 ? dbLabels : [...fallback];
}
