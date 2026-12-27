import { services } from "@/domain/controls";
import { randomBytes } from "node:crypto";

// Gmail send-only + identity. gmail.send is the narrowest scope that lets us send on the user's behalf;
// openid+email lets us learn which address they connected (stored as the From/User).
export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.send"].join(" ");

// Public origin the OAuth redirect must return to. Fixed via JOBPILOT_PUBLIC_URL so it matches the exact
// redirect URI registered in Google Cloud (Google requires an exact match); falls back to request headers.
export function publicBaseUrl(request: Request) {
  const envUrl = process.env.JOBPILOT_PUBLIC_URL;
  if (envUrl) return envUrl.replace(/\/$/, "");
  return new URL(request.url).origin;
}

export function redirectUri(request: Request) {
  return `${publicBaseUrl(request)}/api/oauth/google/callback`;
}

export function buildAuthUrl(params: { clientId: string; redirectUri: string; state: string }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", services().delivery ? GOOGLE_SCOPES : "openid email");
  if (services().delivery) url.searchParams.set("access_type", "offline"); // ask for a refresh token
  url.searchParams.set("prompt", services().delivery ? "consent" : "select_account"); // force refresh_token issuance on re-connect
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeCode(params: { code: string; clientId: string; clientSecret: string; redirectUri: string }) {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { ok: false as const, status: res.status };
    return { ok: true as const, data: (await res.json()) as { refresh_token?: string; access_token?: string; id_token?: string } };
  } catch {
    return { ok: false as const, status: 504 };
  }
}

export async function emailFromIdToken(idToken: string | undefined, audience: string) {
  if (!idToken) return null;
  try {
    const { OAuth2Client } = await import("google-auth-library");
    const ticket = await new OAuth2Client().verifyIdToken({ idToken, audience });
    const claims = ticket.getPayload();
    if (!claims?.email_verified || !claims.email) return null;
    // Require an authoritative mailbox provider for email-based account linking.
    if (!claims.email.toLowerCase().endsWith("@gmail.com") && !claims.hd) return null;
    return claims.email.toLowerCase();
  } catch {
    return null;
  }
}

export function randomState() {
  return randomBytes(16).toString("hex");
}

// Exchange a stored refresh token for a short-lived access token (used by the Gmail API send adapter).
export async function googleAccessToken(params: { clientId: string; clientSecret: string; refreshToken: string }) {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    refresh_token: params.refreshToken,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string };
  return data.access_token || null;
}
