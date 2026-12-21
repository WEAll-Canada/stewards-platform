import type { APIRoute } from "astro";
import { currentUser } from "../../../lib/auth";
import {
  addStewardMessage,
  getOrCreateDmThread,
  getStewardThreadInfo,
  getUserById,
  isThreadParticipant,
  userCanMessage,
} from "../../../lib/db";
import { emailNotify } from "../../../lib/notify-email";

export const POST: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") {
    return Response.json({ error: "Sign in required." }, { status: 401 });
  }
  if (!(await userCanMessage(user.id))) {
    return Response.json({ error: "Messaging is turned off in your preferences." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const text = String(body.body ?? "").trim();
  if (!text) return Response.json({ error: "Message cannot be empty." }, { status: 400 });
  if (text.length > 4000) return Response.json({ error: "Message is too long." }, { status: 400 });

  let threadId = Number(body.threadId);
  const toUserId = Number(body.toUserId);

  if (!Number.isFinite(threadId) || threadId <= 0) {
    if (!Number.isFinite(toUserId)) {
      return Response.json({ error: "Choose someone to message." }, { status: 400 });
    }
    const other = await getUserById(toUserId);
    if (!other || other.status !== "active") {
      return Response.json({ error: "Steward not found." }, { status: 404 });
    }
    if (!(await userCanMessage(toUserId))) {
      return Response.json({ error: "That steward is not accepting messages." }, { status: 403 });
    }
    threadId = await getOrCreateDmThread(user.id, toUserId);
  } else if (!(await isThreadParticipant(threadId, user.id))) {
    // Only people in a conversation can post to it.
    return Response.json({ error: "Conversation not found." }, { status: 404 });
  }

  const fromName = user.display_name || "A steward";
  const others = await addStewardMessage(threadId, user.id, text, fromName);
  // Optional email (Roadmap 9.5): only for people who turned it on in Settings.
  // Group messages say which group ("New message in Book club").
  const info = await getStewardThreadInfo(threadId);
  await emailNotify({
    kind: "messages",
    userIds: others,
    subject: info?.is_group ? `New message in ${info.label}` : `New message from ${fromName}`,
    summary: info?.is_group
      ? `${fromName} sent a message in ${info.label} on the WEAll Canada Stewards Platform.`
      : `${fromName} sent you a message on the WEAll Canada Stewards Platform.`,
    href: `/stewards/messages?thread=${threadId}`,
    origin: url.origin,
  });
  return Response.json({ ok: true, threadId });
};
