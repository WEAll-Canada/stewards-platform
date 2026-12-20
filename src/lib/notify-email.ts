// Roadmap 9.5: optional emails for new messages, forum replies and @mentions.
// Bell notices are always on; emails go only to people who turned that kind on in Settings (Q9.3).
// No SQL here (see db.ts). An email problem never stops the message, reply or comment itself.
import { listEmailNotifyRecipients, type EmailNotifyKind } from "./db";
import { sendEmailBatch } from "./email";

export async function emailNotify(input: {
  kind: EmailNotifyKind;
  userIds: number[];
  subject: string;
  /** One or two plain sentences saying what happened (no private content beyond what the bell shows). */
  summary: string;
  /** Site-relative link, e.g. "/stewards/messages?thread=4". */
  href: string;
  origin: string;
}): Promise<number> {
  try {
    const people = await listEmailNotifyRecipients(input.kind, input.userIds);
    if (people.length === 0) return 0;
    const text = [
      input.summary,
      "",
      `Open it here: ${input.origin}${input.href}`,
      "",
      `You get these emails because you turned them on. Change this in your Settings: ${input.origin}/stewards/profile?tab=settings`,
    ].join("\n");
    const result = await sendEmailBatch(
      people.map((p) => ({ to: p.email, subject: input.subject.slice(0, 200), text })),
    );
    return result.ok ? result.sent : 0;
  } catch {
    return 0;
  }
}
