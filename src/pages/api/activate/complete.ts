import type { APIRoute } from "astro";
import { hashPassword, startSession } from "../../../lib/auth";
import {
  claimImportedSteward,
  consumeActivationToken,
  getValidActivationToken,
} from "../../../lib/db";

export const POST: APIRoute = async ({ request }) => {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const body = (input ?? {}) as Record<string, unknown>;
  const token = String(body.token ?? "").trim();
  const password = String(body.password ?? "");

  if (!token) {
    return Response.json({ error: "Activation token is missing." }, { status: 400 });
  }
  if (password.length < 8) {
    return Response.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const record = await getValidActivationToken(token);
  if (!record) {
    return Response.json(
      { error: "This activation link is invalid or has expired. Please request a new one." },
      { status: 400 },
    );
  }

  const passwordHash = await hashPassword(password);
  const claimed = await claimImportedSteward({
    email: record.email,
    passwordHash,
    displayName: record.displayName,
  });

  if (!claimed.ok) {
    const message =
      claimed.reason === "already_set"
        ? "This account already has a password. Please sign in on the login page."
        : "Could not activate this account. Please contact an admin.";
    return Response.json({ error: message }, { status: 409 });
  }

  await consumeActivationToken(token);
  const session = await startSession(record.userId, request);

  return new Response(JSON.stringify({ ok: true, redirect: "/stewards/dashboard" }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": session.header,
    },
  });
};
