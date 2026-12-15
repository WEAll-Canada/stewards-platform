// Shared access checks for the Commons API routes (no SQL here).
import { currentUser, hasRole } from "./auth";
import { getCircleRole } from "./db";
import type { StewardUser } from "./db";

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
