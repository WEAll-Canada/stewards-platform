// Commons items on a forum or thread page (Roadmap 9.2 follow-up, 2026-12-20): which connected items
// this person may see, and which items they may connect from here. No SQL here (db.ts has it).
import { hasRole } from "./auth";
import { canConnectResourceToForum, canSeeResource, circleAccess, type CommonsAccess } from "./commons-access";
import {
  getCircleRole,
  listCircles,
  listConnectableResources,
  listLinkedResources,
  type ForumRow,
  type StewardUser,
} from "./db";

export type ForumItem = { id: number; title: string; circle_name: string; canDisconnect: boolean; threadTitle: string | null; threadId: number | null };
export type ConnectCandidate = { id: number; title: string; circle_name: string; otherPlaces: number };

/**
 * Items connected to the forum (threadId null) or one thread, plus the items this person could
 * connect here: approved items they can edit, from the forum's circle (alliance forums: from any
 * circle they belong to; admins: any circle).
 */
export async function forumItems(
  forum: Pick<ForumRow, "id" | "circle_id">,
  threadId: number | null,
  user: StewardUser,
  canPost: boolean,
): Promise<{ connected: ForumItem[]; candidates: ConnectCandidate[] }> {
  const accessCache = new Map<number, CommonsAccess>();
  const accessFor = async (circleId: number) => {
    let a = accessCache.get(circleId);
    if (!a) {
      a = await circleAccess(user, circleId);
      accessCache.set(circleId, a);
    }
    return a;
  };

  const rows = await listLinkedResources(forum.id, threadId);
  const connected: ForumItem[] = [];
  for (const r of rows) {
    const a = await accessFor(r.circle_id);
    if (!canSeeResource(r, a)) continue;
    connected.push({
      id: r.id,
      title: r.title,
      circle_name: r.circle_name,
      canDisconnect: canConnectResourceToForum(r, a),
      threadId: r.link_thread_title ? r.link_thread_id : null,
      threadTitle: r.link_thread_title,
    });
  }

  if (!canPost) return { connected, candidates: [] };
  let circleIds: number[];
  if (forum.circle_id) {
    circleIds = [forum.circle_id];
  } else {
    const all = await listCircles();
    circleIds = hasRole(user, "admin")
      ? all.map((c) => c.id)
      : (await Promise.all(all.map(async (c) => ((await getCircleRole(c.id, user.id)) ? c.id : null)))).filter((id): id is number => id !== null);
  }
  const candidates: ConnectCandidate[] = [];
  for (const r of await listConnectableResources(circleIds)) {
    if (!canConnectResourceToForum(r, await accessFor(r.circle_id))) continue;
    // Already connected right here (the whole forum on a forum page, this thread on a thread page).
    const here = rows.some((x) => x.id === r.id && (threadId ? x.link_thread_id === threadId : x.link_thread_id === null));
    if (here) continue;
    candidates.push({ id: r.id, title: r.title, circle_name: r.circle_name, otherPlaces: r.forum_link_count });
  }
  return { connected, candidates };
}
