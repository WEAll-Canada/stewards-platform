import type { APIRoute } from "astro";
import { startSession } from "../../../../lib/auth";
import { findUserByEmail, findUserByGoogleSub, linkGoogleSub } from "../../../../lib/db";
import {
  exchangeGoogleCode,
  fetchGoogleUserInfo,
  googleOAuthConfigured,
} from "../../../../lib/google";

const STATE_COOKIE = "google_oauth_state";

function readCookie(header: string | null, name: string): string {
  if (!header) return "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

function clearStateCookie(): string {
  return `${STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function redirectWithClear(location: string, extraCookies: string[] = []): Response {
  const headers = new Headers({ Location: location });
  headers.append("Set-Cookie", clearStateCookie());
  for (const cookie of extraCookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

export const GET: APIRoute = async ({ request }) => {
  if (!googleOAuthConfigured()) {
    return redirectWithClear("/stewards/login?error=google_unconfigured");
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const errorParam = url.searchParams.get("error") ?? "";

  if (errorParam || !code || !state) {
    return redirectWithClear("/stewards/login?error=google_cancelled");
  }

  const expectedState = readCookie(request.headers.get("cookie"), STATE_COOKIE);
  if (!expectedState || expectedState !== state) {
    return redirectWithClear("/stewards/login?error=google_state");
  }

  const tokenResult = await exchangeGoogleCode(request, code);
  if ("error" in tokenResult) {
    return redirectWithClear("/stewards/login?error=google_token");
  }

  const info = await fetchGoogleUserInfo(tokenResult.accessToken);
  if ("error" in info || !info.emailVerified) {
    return redirectWithClear("/stewards/login?error=google_unverified");
  }

  let user = await findUserByGoogleSub(info.sub);
  if (!user) {
    user = await findUserByEmail(info.email);
  }

  if (!user) {
    const params = new URLSearchParams({ email: info.email });
    if (info.name) params.set("name", info.name);
    params.set("notice", "no_account");
    return redirectWithClear(`/stewards/apply?${params.toString()}`);
  }

  if (user.status === "disabled") {
    return redirectWithClear("/stewards/login?error=disabled");
  }

  if (!user.google_sub) {
    await linkGoogleSub(user.id, info.sub);
  }

  const session = await startSession(user.id, request);
  const target =
    user.status === "applicant"
      ? "/stewards/pending"
      : user.roles.includes("admin")
        ? "/stewards/admin"
        : "/stewards/dashboard";

  return redirectWithClear(target, [session.header]);
};
