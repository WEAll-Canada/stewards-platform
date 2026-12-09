import type { APIRoute } from "astro";
import { createActivationToken, findUserByEmail } from "../../../lib/db";
import { sendEmail } from "../../../lib/email";
import { checkSubmission } from "../../../lib/protect";

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const check = await checkSubmission(clientAddress, body.turnstileToken);
  if (!check.ok) return Response.json({ error: check.error }, { status: check.status });

  const email = String(body.email ?? "").trim().toLowerCase();
  if (!email || !email.includes("@") || email.length > 200) {
    return Response.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  const existing = await findUserByEmail(email);
  if (!existing) {
    return Response.json({ ok: true, mode: "not_found" });
  }
  if (existing.status === "disabled") {
    return Response.json(
      { error: "This account is disabled. Please contact an admin." },
      { status: 403 },
    );
  }
  if (existing.status === "applicant") {
    return Response.json(
      {
        error: "Your application is still pending admin review.",
        redirect: "/stewards/login",
      },
      { status: 409 },
    );
  }
  if (existing.password_hash) {
    return Response.json(
      {
        error: "This account already has a password. Please sign in on the login page.",
        redirect: "/stewards/login",
      },
      { status: 409 },
    );
  }

  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString().replace(/\.\d{3}Z$/, "Z");
  const token = await createActivationToken(existing.id, expiresAt);
  const origin = new URL(request.url).origin;
  const link = `${origin}/stewards/activate?token=${encodeURIComponent(token)}`;

  const result = await sendEmail({
    to: existing.email,
    subject: "Activate your WEAll Canada Stewards account",
    text: [
      `Hi${existing.display_name ? ` ${existing.display_name}` : ""},`,
      "",
      "Use this one-time link to set your password and sign in to the WEAll Canada Stewards Platform:",
      link,
      "",
      "This link expires in 1 hour. If you did not request it, you can ignore this email.",
    ].join("\n"),
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 502 });
  }

  return Response.json({
    ok: true,
    mode: "magic_link",
    message: "Check your email for a one-time link to set your password and sign in.",
  });
};
