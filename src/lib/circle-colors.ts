/**
 * 20-colour library for circles.
 * Each colour has a plain-English name, a primary hex for map nodes/swatches/accents,
 * and a 4-arc ring palette for the WeAllCircle SVG mark.
 */
export interface CircleColorDef {
  token: string;
  label: string;
  hex: string;
  ring: readonly [string, string, string, string];
}

export const CIRCLE_COLORS = [
  { token: "charcoal", label: "Charcoal", hex: "#1f2937", ring: ["#1f2937", "#475569", "#1f2937", "#0f172a"] },
  { token: "sky", label: "Sky Blue", hex: "#00a9e0", ring: ["#00a9e0", "#00a9e0", "#0c4da2", "#00a9e0"] },
  { token: "cobalt", label: "Cobalt", hex: "#0c4da2", ring: ["#0c4da2", "#0c4da2", "#00a9e0", "#0c4da2"] },
  { token: "tangerine", label: "Tangerine", hex: "#ff8200", ring: ["#ff8200", "#fdda24", "#ff8200", "#fa4616"] },
  { token: "emerald", label: "Emerald", hex: "#10b726", ring: ["#10b726", "#84bd00", "#10b726", "#10b726"] },
  { token: "sunflower", label: "Sunflower", hex: "#eab308", ring: ["#eab308", "#fdda24", "#eab308", "#d97706"] },
  { token: "lime", label: "Lime", hex: "#84bd00", ring: ["#84bd00", "#a3e635", "#84bd00", "#65a30d"] },
  { token: "vermilion", label: "Vermilion", hex: "#fa4616", ring: ["#fa4616", "#ff8200", "#fa4616", "#dc2626"] },
  { token: "teal", label: "Teal", hex: "#0d9488", ring: ["#0d9488", "#14b8a6", "#0d9488", "#0f766e"] },
  { token: "indigo", label: "Indigo", hex: "#4f46e5", ring: ["#4f46e5", "#6366f1", "#4f46e5", "#3730a3"] },
  { token: "plum", label: "Plum", hex: "#9333ea", ring: ["#9333ea", "#a855f7", "#9333ea", "#6b21a8"] },
  { token: "rose", label: "Rose", hex: "#e11d48", ring: ["#e11d48", "#f43f5e", "#e11d48", "#be123c"] },
  { token: "amber", label: "Amber", hex: "#d97706", ring: ["#d97706", "#f59e0b", "#d97706", "#b45309"] },
  { token: "cyan", label: "Cyan", hex: "#06b6d4", ring: ["#06b6d4", "#22d3ee", "#06b6d4", "#0891b2"] },
  { token: "forest", label: "Forest", hex: "#15803d", ring: ["#15803d", "#22c55e", "#15803d", "#166534"] },
  { token: "navy", label: "Navy", hex: "#1e3a8a", ring: ["#1e3a8a", "#2563eb", "#1e3a8a", "#172554"] },
  { token: "magenta", label: "Magenta", hex: "#c026d3", ring: ["#c026d3", "#e879f9", "#c026d3", "#86198f"] },
  { token: "coral", label: "Coral", hex: "#f97316", ring: ["#f97316", "#fb923c", "#f97316", "#ea580c"] },
  { token: "olive", label: "Olive", hex: "#65a30d", ring: ["#65a30d", "#84cc16", "#65a30d", "#4d7c0f"] },
  { token: "slate", label: "Slate", hex: "#475569", ring: ["#475569", "#64748b", "#475569", "#334155"] },
] as const satisfies readonly CircleColorDef[];

export const CIRCLE_COLOR_TOKENS = CIRCLE_COLORS.map((c) => c.token) as unknown as readonly [
  (typeof CIRCLE_COLORS)[number]["token"],
  ...(typeof CIRCLE_COLORS)[number]["token"][],
];

export type CircleColorToken = (typeof CIRCLE_COLORS)[number]["token"];

const LEGACY_TOKEN_MAP: Record<string, CircleColorToken> = {
  central: "charcoal",
  knowledge: "sky",
  master: "sky",
  policy: "cobalt",
  liberating: "tangerine",
  grassroots: "emerald",
};

const COLOR_BY_TOKEN = new Map<string, CircleColorDef>(
  CIRCLE_COLORS.map((c) => [c.token, c]),
);

/** Normalize a stored or legacy token to a valid 20-colour token. */
export function normalizeCircleColorToken(token: string | null | undefined): CircleColorToken {
  const raw = (token ?? "").trim();
  if (COLOR_BY_TOKEN.has(raw)) return raw as CircleColorToken;
  if (raw in LEGACY_TOKEN_MAP) return LEGACY_TOKEN_MAP[raw];
  return "sky";
}

/** Look up the full colour definition (falling back to Sky Blue for unknown/legacy tokens). */
export function getCircleColor(token: string | null | undefined): CircleColorDef {
  return COLOR_BY_TOKEN.get(normalizeCircleColorToken(token)) ?? CIRCLE_COLORS[1];
}

/**
 * Return colours from the 20-colour library that are not used by other circles.
 * When editing or setting up an existing circle, pass its current token so it remains selectable.
 */
export function getAvailableCircleColors(
  usedTokens: Iterable<string>,
  currentToken?: string | null,
): CircleColorDef[] {
  const normalizedCurrent = currentToken ? normalizeCircleColorToken(currentToken) : null;
  const used = new Set<string>();
  for (const t of usedTokens) {
    used.add(normalizeCircleColorToken(t));
  }
  return CIRCLE_COLORS.filter(
    (c) => c.token === normalizedCurrent || !used.has(c.token),
  );
}
