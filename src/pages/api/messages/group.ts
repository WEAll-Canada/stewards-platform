// Group messages: start a group (up to 20 people, optional name), rename it, add or remove people,
// or leave. Any member of a group can do any of these. People who turned messages off in their
// Settings can't be added. No SQL here (see db.ts).
import type { APIRoute } from "astro";
import { currentUser } from "../../../lib/auth";
import {
  GROUP_MESSAGE_MAX_MEMBERS,
  addGroupMembers,
  addStewardMessage,
  checkGroupInvitees,
  createGroupThread,
  getStewardThreadInfo,
  removeGroupMember,
  renameGroupThread,
  userCanMessage,
} from "../../../lib/db";
import { emailNotify } from "../../../lib/notify-email";

const MAX = GROUP_MESSAGE_MAX_MEMBERS;
const err = (error: string, status = 400) => Response.json({ error }, { status });

function idList(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

function refusedMessage(names: string[]): string {
  const who = names.length === 1 ? `${names[0]} has` : `${names.join(", ")} have`;
  return `${who} turned off messages in their Settings, so they can't be added to a group.`;
}

export const POST: APIRoute = async ({ request, url }) => {
  const user = await currentUser(request);
  if (!user || user.status !== "active") return err("Sign in required.", 401);

  let input: Record<string, unknown>;
  try {
    input = ((await request.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return err("Request body must be JSON.");
  }
  const action = String(input.action ?? "");
  // Anyone can leave a group, even with messages turned off; everything else needs messaging on.
  if (action !== "leave" && !(await userCanMessage(user.id))) {
    return err("Messaging is turned off in your preferences.", 403);
  }
  const actorName = user.display_name || "A steward";

  if (action === "create") {
    const others = idList(input.memberIds).filter((id) => id !== user.id);
    const name = String(input.name ?? "").trim();
    const text = String(input.body ?? "").trim();
    if (name.length > 80) return err("Group names can be up to 80 characters.");
    if (text.length > 4000) return err("Message is too long.");
    if (others.length < 2) return err("Pick at least two people for a group. To message one person, use “New message”.");
    if (others.length + 1 > MAX) return err(`A group can have up to ${MAX} people, including you.`);
    const check = await checkGroupInvitees(others);
    if (check.refused.length) return err(refusedMessage(check.refused), 403);
    if (check.missing.length) return err("Some of those people could not be found.", 404);

    const threadId = await createGroupThread(user.id, actorName, check.ok, name);
    if (text) {
      const notified = await addStewardMessage(threadId, user.id, text, actorName);
      const info = await getStewardThreadInfo(threadId);
      await emailNotify({
        kind: "messages",
        userIds: notified,
        subject: `New message in ${info?.label ?? "a group"}`,
        summary: `${actorName} sent a message in ${info?.label ?? "a group"} on the WEAll Canada Stewards Platform.`,
        href: `/stewards/messages?thread=${threadId}`,
        origin: url.origin,
      });
    }
    return Response.json({ ok: true, threadId });
  }

  const threadId = Number(input.threadId);
  if (!Number.isInteger(threadId) || threadId <= 0) return err("Choose a conversation.");
  const info = await getStewardThreadInfo(threadId);
  // Only current members can change a group.
  if (!info || !info.member_ids.includes(user.id)) return err("Conversation not found.", 404);
  if (!info.is_group) return err("This is a one-to-one conversation, not a group.");

  if (action === "rename") {
    const name = String(input.name ?? "").trim();
    if (name.length > 80) return err("Group names can be up to 80 characters.");
    if (name === info.name) return Response.json({ ok: true, threadId });
    await renameGroupThread(threadId, user.id, actorName, name);
    return Response.json({ ok: true, threadId });
  }

  if (action === "add") {
    const ids = idList(input.memberIds).filter((id) => !info.member_ids.includes(id));
    if (ids.length === 0) return err("Pick someone who isn't in the group yet.");
    if (info.member_ids.length + ids.length > MAX) {
      const room = Math.max(0, MAX - info.member_ids.length);
      return err(
        room === 0
          ? `This group is full: a group can have up to ${MAX} people.`
          : `A group can have up to ${MAX} people. There's room for ${room} more.`,
      );
    }
    const check = await checkGroupInvitees(ids);
    if (check.refused.length) return err(refusedMessage(check.refused), 403);
    if (check.missing.length) return err("Some of those people could not be found.", 404);
    await addGroupMembers(threadId, user.id, actorName, check.ok);
    return Response.json({ ok: true, threadId });
  }

  if (action === "remove" || action === "leave") {
    const target = action === "leave" ? user.id : Number(input.userId);
    if (!info.member_ids.includes(target)) return err("That person isn't in this group.", 404);
    await removeGroupMember(threadId, user.id, actorName, target);
    return Response.json({ ok: true, threadId, left: target === user.id });
  }

  return err("Unknown action.");
};
