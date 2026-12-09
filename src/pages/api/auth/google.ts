import type { APIRoute } from "astro";
import { buildGoogleAuthUrl, googleOAuthConfigured } from "../../../lib/google";

const STATE_COOKIE = "google_oauth_state";

export const GET: APIRoute = async ({ request }) => {
  if (!googleOAuthConfigured()) {
    return new Response(null, {
      status: 302,
      headers: { Location: "/stewards/login?error=google_unconfigured" },
    });
  }

  const state = crypto.randomUUID();
  const secure = new URL(request.url).protocol === "https:";
  const cookie = `${STATE_COOKIE}=${encodeURIComponent(state)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure ? "; Secure" : ""}`;

  return new Response(null, {
    status: 302,
    headers: {
      Location: buildGoogleAuthUrl(request, state),
      "Set-Cookie": cookie,
    },
  });
};
