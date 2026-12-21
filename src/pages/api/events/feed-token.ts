import type { APIRoute } from "astro";
import { currentUser } from "../../../lib/auth";
import { getOrCreateCalendarToken, resetCalendarToken } from "../../../lib/db";

// Roadmap 5.7: this person's private calendar subscription link. { reset: true } makes a new one,
// so the old link stops working.
export const POST: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    // An empty body just asks for the link.
  }
  const token = body.reset === true ? await resetCalendarToken(user.id) : await getOrCreateCalendarToken(user.id);
  const httpsUrl = `${url.origin}/api/events/feed/${token}.ics`;
  return Response.json(
    { ok: true, url: httpsUrl, webcal: httpsUrl.replace(/^https?:\/\//, "webcal://") },
    { headers: { "Cache-Control": "no-store" } },
  );
};
