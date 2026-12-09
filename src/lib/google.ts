// Google OAuth 2.0 / OpenID Connect helpers for steward login and account claiming.
import { env } from "cloudflare:workers";

function googleCredentials(): { clientId: string; clientSecret: string } {
  const e = env as unknown as Record<string, unknown>;
  const clientId = String(e.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = String(e.GOOGLE_CLIENT_SECRET ?? "").trim();
  return { clientId, clientSecret };
}

export function googleOAuthConfigured(): boolean {
  const { clientId, clientSecret } = googleCredentials();
  return Boolean(clientId && clientSecret);
}

export function googleRedirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/auth/google/callback`;
}

export function buildGoogleAuthUrl(request: Request, state: string): string {
  const { clientId } = googleCredentials();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(
  request: Request,
  code: string,
): Promise<{ accessToken: string } | { error: string }> {
  const { clientId, clientSecret } = googleCredentials();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: googleRedirectUri(request),
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    return { error: "Could not complete Google sign-in. Please try again." };
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    return { error: "Google did not return an access token." };
  }
  return { accessToken: data.access_token };
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<
  | { sub: string; email: string; emailVerified: boolean; name: string }
  | { error: string }
> {
  const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { error: "Could not read your Google profile." };
  }
  const data = (await res.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  if (!data.sub || !data.email) {
    return { error: "Google account did not include an email address." };
  }
  return {
    sub: data.sub,
    email: data.email.trim().toLowerCase(),
    emailVerified: Boolean(data.email_verified),
    name: String(data.name ?? "").trim(),
  };
}
