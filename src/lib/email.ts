// Outbound email helper. Uses Resend when RESEND_API_KEY is set; otherwise simulates locally.
import { env } from "cloudflare:workers";

export type SendResult =
  | { ok: true; mode: "sent"; providerId: string }
  | { ok: true; mode: "simulated"; providerId: null }
  | { ok: false; error: string };

export function emailConfigured(): boolean {
  return Boolean(String(env.RESEND_API_KEY ?? ""));
}

export async function sendEmail(input: {
  to: string | string[];
  subject: string;
  text: string;
  from?: string;
}): Promise<SendResult> {
  const apiKey = String(env.RESEND_API_KEY ?? "");
  const from = input.from || String(env.EMAIL_FROM ?? "WeAll Canada <contact@weallcanada.org>");
  const to = Array.isArray(input.to) ? input.to : [input.to];

  if (!apiKey) {
    return { ok: true, mode: "simulated", providerId: null };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject: input.subject,
      text: input.text,
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    return { ok: false, error: `Email provider error: ${detail.slice(0, 200)}` };
  }

  const data = (await res.json()) as { id?: string };
  return { ok: true, mode: "sent", providerId: data.id ?? "unknown" };
}

/**
 * Send the same kind of email to many people, each getting their own copy (no one sees the other
 * addresses). Uses Resend's batch sending: one request per 100 emails, so a large list stays well
 * inside a Worker's request limits. Simulated locally when RESEND_API_KEY isn't set.
 */
export async function sendEmailBatch(
  messages: { to: string; subject: string; text: string }[],
  from?: string,
): Promise<{ ok: boolean; mode: "sent" | "simulated"; sent: number; error?: string }> {
  const apiKey = String(env.RESEND_API_KEY ?? "");
  const sender = from || String(env.EMAIL_FROM ?? "WeAll Canada <contact@weallcanada.org>");
  if (messages.length === 0) return { ok: true, mode: apiKey ? "sent" : "simulated", sent: 0 };
  if (!apiKey) return { ok: true, mode: "simulated", sent: messages.length };

  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({ from: sender, to: [m.to], subject: m.subject, text: m.text }));
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const detail = await res.text();
      return { ok: false, mode: "sent", sent, error: `Email provider error: ${detail.slice(0, 200)}` };
    }
    sent += chunk.length;
  }
  return { ok: true, mode: "sent", sent };
}
