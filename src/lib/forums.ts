// Forums and outside chat links. No SQL here: shared by pages, API routes and db.ts.
//
// Client revisions (2026-12-21) — the model now:
// - Every circle has ONE forum section, plus one Alliance-wide section (a `forums` row with
//   is_section = 1). Old boards were turned into threads (migrations/0055_forum_sections.sql).
// - Any member of a circle starts threads in its section; any steward starts threads in the
//   Alliance-wide section. Stewards outside a circle can read its section and its public threads,
//   and reply to public threads, but can't start threads there.
// - Each thread is public (every steward) or private (that circle's members and site admins),
//   chosen by whoever starts it; the starter and moderators can change it. Alliance-wide threads
//   are always public.
// - Moderators: the circle's leads (anyone holding a named role there) in their own section, and
//   site admins everywhere. They edit, hide and delete any thread or post and change visibility.
// - Every section starts with "General" (public) and "Circle chat" (private); Alliance-wide with
//   "General".

export const FORUM_VISIBILITIES = ["circle", "stewards"] as const;
export type ForumVisibility = (typeof FORUM_VISIBILITIES)[number];

export const FORUM_VISIBILITY_LABELS: Record<ForumVisibility, string> = {
  circle: "Circle members only",
  stewards: "All stewards",
};

export function isForumVisibility(v: unknown): v is ForumVisibility {
  return typeof v === "string" && (FORUM_VISIBILITIES as readonly string[]).includes(v);
}

export const THREAD_VISIBILITIES = ["public", "private"] as const;
export type ThreadVisibility = (typeof THREAD_VISIBILITIES)[number];

export const THREAD_VISIBILITY_LABELS: Record<ThreadVisibility, string> = {
  public: "Public · all stewards can read and reply",
  private: "Private · circle members only",
};

export function isThreadVisibility(v: unknown): v is ThreadVisibility {
  return typeof v === "string" && (THREAD_VISIBILITIES as readonly string[]).includes(v);
}

/** The Alliance-wide section's name. */
export const ALLIANCE_SECTION_TITLE = "Alliance-wide";

/** Starter threads every section gets (Alliance-wide gets only the public one). */
export const STARTER_THREADS: { key: string; title: string; visibility: ThreadVisibility }[] = [
  { key: "general", title: "General", visibility: "public" },
  { key: "circle_chat", title: "Circle chat", visibility: "private" },
];

export const FORUM_TITLE_MAX = 120;
export const FORUM_DESCRIPTION_MAX = 1000;
export const THREAD_TITLE_MAX = 160;
export const CHAT_LABEL_MAX = 60;
export const CHAT_LINKS_MAX = 6;
/** Q9.5: a Commons item can be connected to several forums and threads, up to this many. */
export const RESOURCE_FORUM_LINKS_MAX = 20;
/** Most people one post can @mention. */
export const MENTIONS_MAX = 20;

/** The forum (section) facts the access rules need. */
export type ForumForAccess = {
  circle_id: number | null;
  visibility: ForumVisibility;
  created_by: number | null;
  archived_at: string | null;
};

/** The viewer: their role in the section's circle ("lead" = holds a named role there). */
export type ForumViewer = { id: number; isAdmin: boolean; circleRole: "member" | "lead" | null };

export type ForumAccess = {
  canView: boolean;
  /** Start threads (circle members, admins; anyone in the Alliance-wide section). */
  canPost: boolean;
  /** Edit, hide and delete any thread or post; change visibility (circle leads, admins). */
  canModerate: boolean;
  /** Edit the section's description and chat links (moderators). */
  canManage: boolean;
};

/** Access to a section (or, for old links, an old board). */
export function forumAccess(forum: ForumForAccess, viewer: ForumViewer): ForumAccess {
  const member = viewer.circleRole !== null;
  const canView = viewer.isAdmin || forum.visibility === "stewards" || (forum.circle_id !== null && member);
  const canModerate = viewer.isAdmin || (forum.circle_id !== null && viewer.circleRole === "lead");
  return {
    canView,
    canPost: canView && !forum.archived_at && (forum.circle_id === null || member || viewer.isAdmin),
    canModerate,
    canManage: canModerate,
  };
}

/** The thread facts the access rules need. */
export type ThreadForAccess = { visibility: ThreadVisibility; created_by: number | null; hidden_at: string | null };

export type ThreadAccess = {
  canView: boolean;
  canReply: boolean;
  canModerate: boolean;
  /** Change the title and public/private (the starter and moderators). */
  canEdit: boolean;
};

/** Whether this person may read a thread with this visibility in this section. */
export function canSeeThreadVisibility(
  visibility: ThreadVisibility,
  circleId: number | null,
  viewer: { isAdmin: boolean; circleRole: "member" | "lead" | null },
): boolean {
  return visibility === "public" || circleId === null || viewer.isAdmin || viewer.circleRole !== null;
}

export function threadAccess(thread: ThreadForAccess, forum: ForumForAccess, viewer: ForumViewer): ThreadAccess {
  const section = forumAccess(forum, viewer);
  const hiddenOk = !thread.hidden_at || canSeeHidden(thread.created_by, viewer.id, section.canModerate);
  const canView = section.canView && hiddenOk && canSeeThreadVisibility(thread.visibility, forum.circle_id, viewer);
  return {
    canView,
    canReply: canView && !forum.archived_at && (!thread.hidden_at || section.canModerate),
    canModerate: canView && section.canModerate,
    canEdit: canView && (section.canModerate || (thread.created_by !== null && thread.created_by === viewer.id)),
  };
}

/** Anyone signed in can start an Alliance-wide thread; a circle's members (and admins) in its section. */
export function canCreateForum(circleId: number | null, viewer: ForumViewer): boolean {
  if (viewer.isAdmin || circleId === null) return true;
  return viewer.circleRole !== null;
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
