import type { APIRoute } from "astro";
import { currentUser } from "../../lib/auth";
import { saveNotificationSettings } from "../../lib/db";

// Roadmap 9.5: a steward turns their own email notifications on or off (Q9.3: all off by default).
// Body: { email_messages, email_forum_replies, email_mentions } (booleans). Only ever the signed-in person's own.
export const POST: APIRoute = async ({ request }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }
  await saveNotificationSettings(user.id, {
    email_messages: body.email_messages === true,
    email_forum_replies: body.email_forum_replies === true,
    email_mentions: body.email_mentions === true,
  });
  return Response.json({ ok: true });
};
