// Shared access checks for the Commons API routes (no SQL here).
import { currentUser, hasRole } from "./auth";
import { getCircleRole } from "./db";
import type { CommonsResourceRow, StewardUser } from "./db";

export type CommonsAccess = {
  user: StewardUser;
  role: "member" | "lead" | null;
  isAdmin: boolean;
  canView: boolean;
  canReview: boolean;
};

export async function signedInUser(request: Request): Promise<StewardUser | Response> {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  return user;
}

export async function circleAccess(user: StewardUser, circleId: number): Promise<CommonsAccess> {
  const role = await getCircleRole(circleId, user.id);
  const isAdmin = hasRole(user, "admin");
  return {
    user,
    role,
    isAdmin,
    canView: !!role || isAdmin,
    canReview: role === "lead" || isAdmin,
  };
}

/**
 * Can this person open this item? Circle members and admins see the circle's approved items
 * (and pending ones they added, or all pending ones if they review). Any other steward sees
 * approved items shared with all stewards or the public, but never folders (Roadmap 6.2).
 */
export function canSeeResource(
  row: Pick<CommonsResourceRow, "status" | "visibility" | "is_folder" | "created_by">,
  access: Pick<CommonsAccess, "canView" | "canReview"> & { user: { id: number } },
): boolean {
  if (row.status === "pending") return access.canView && (access.canReview || row.created_by === access.user.id);
  if (row.status !== "approved" && row.status !== "merged") return false;
  if (access.canView) return true;
  return row.status === "approved" && !row.is_folder && (row.visibility === "stewards" || row.visibility === "public");
}

export async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  try {
    const body = await request.json();
    return (body ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
}

export const notFound = () => Response.json({ error: "Not found." }, { status: 404 });
export const forbidden = (error = "You can't do that here.") => Response.json({ error }, { status: 403 });

/**
 * Roadmap 9.2: may this person connect the item to a forum (or disconnect it)? The same people who
 * can edit it: its circle's members for built-in items, its author, the circle's named roles and admins.
 */
export function canConnectResourceToForum(
  row: Pick<CommonsResourceRow, "status" | "is_folder" | "core_key" | "created_by">,
  access: Pick<CommonsAccess, "canView" | "canReview"> & { user: { id: number } },
): boolean {
  return (
    access.canView &&
    row.status === "approved" &&
    !row.is_folder &&
    (!!row.core_key || row.created_by === access.user.id || access.canReview)
  );
}
