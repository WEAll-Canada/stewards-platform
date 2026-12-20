// Forums (discussion boards) and outside chat links (Roadmap Phase 9a: 9.1, 9.2, 9.6). No SQL here:
// shared by pages, API routes and db.ts.
//
// Decisions (src/docs/ROADMAP.md, Part D):
// - Q9.1: admins create forums for the whole alliance or for any circle. Any member of a circle
//   creates forums for that circle. The circle's named roles (Leader, Delegate, Facilitator,
//   Secretary) and admins moderate: they hide posts and threads, edit or archive the forum.
//   Whoever made a forum can also edit its name, description and chat links.
// - Q9.2: a forum is for its circle's members only, or for all stewards. No public forums.
//   Alliance-wide forums (no circle) are always for all stewards.

export const FORUM_VISIBILITIES = ["circle", "stewards"] as const;
export type ForumVisibility = (typeof FORUM_VISIBILITIES)[number];

export const FORUM_VISIBILITY_LABELS: Record<ForumVisibility, string> = {
  circle: "Circle members only",
  stewards: "All stewards",
};

export function isForumVisibility(v: unknown): v is ForumVisibility {
  return typeof v === "string" && (FORUM_VISIBILITIES as readonly string[]).includes(v);
}

export const FORUM_TITLE_MAX = 120;
export const FORUM_DESCRIPTION_MAX = 1000;
export const THREAD_TITLE_MAX = 160;
export const CHAT_LABEL_MAX = 60;
export const CHAT_LINKS_MAX = 6;
/** Q9.5: a Commons item can be connected to several forums and threads, up to this many. */
export const RESOURCE_FORUM_LINKS_MAX = 20;

/** The forum facts the access rules need. */
export type ForumForAccess = {
  circle_id: number | null;
  visibility: ForumVisibility;
  created_by: number | null;
  archived_at: string | null;
};

/** The viewer: their role in the forum's circle ("lead" = holds a named role there). */
export type ForumViewer = { id: number; isAdmin: boolean; circleRole: "member" | "lead" | null };

export type ForumAccess = {
  canView: boolean;
  /** Start threads and reply (not in archived forums). */
  canPost: boolean;
  /** Hide and unhide posts and threads, archive the forum (named roles and admins). */
  canModerate: boolean;
  /** Edit the name, description, audience and chat links (moderators and whoever made it). */
  canManage: boolean;
};

export function forumAccess(forum: ForumForAccess, viewer: ForumViewer): ForumAccess {
  const member = viewer.circleRole !== null;
  const canView = viewer.isAdmin || forum.visibility === "stewards" || (forum.circle_id !== null && member);
  const canModerate = viewer.isAdmin || (forum.circle_id !== null && viewer.circleRole === "lead");
  return {
    canView,
    canPost: canView && !forum.archived_at,
    canModerate,
    canManage: canModerate || (canView && forum.created_by === viewer.id),
  };
}

/** Q9.1: no circle (the whole alliance) = admins only; a circle = its members or admins. */
export function canCreateForum(circleId: number | null, viewer: ForumViewer): boolean {
  if (viewer.isAdmin) return true;
  return circleId !== null && viewer.circleRole !== null;
}

/** Who may see a hidden post or thread: moderators and the person who wrote it. */
export function canSeeHidden(authorId: number | null, viewerId: number, canModerate: boolean): boolean {
  return canModerate || (authorId !== null && authorId === viewerId);
}

// ---------------------------------------------------------------------------
// Outside chat links (9.6): WhatsApp, Signal and the like. Only https links are kept.

const CHAT_SERVICES: { host: RegExp; name: string }[] = [
  { host: /(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com)$/i, name: "WhatsApp" },
  { host: /(^|\.)(signal\.group|signal\.me|signal\.org)$/i, name: "Signal" },
  { host: /(^|\.)(t\.me|telegram\.me|telegram\.org)$/i, name: "Telegram" },
  { host: /(^|\.)(discord\.gg|discord\.com)$/i, name: "Discord" },
  { host: /(^|\.)slack\.com$/i, name: "Slack" },
  { host: /(^|\.)(matrix\.to|element\.io)$/i, name: "Matrix" },
];

/** A cleaned https link, or null if it isn't one. */
export function cleanChatUrl(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  if (!text || text.length > 500) return null;
  try {
    const u = new URL(text);
    if (u.protocol !== "https:" || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** "WhatsApp", "Signal"… from the link, or "Group chat" for anything else. */
export function chatServiceName(url: string): string {
  try {
    const host = new URL(url).hostname;
    return CHAT_SERVICES.find((s) => s.host.test(host))?.name ?? "Group chat";
  } catch {
    return "Group chat";
  }
}
