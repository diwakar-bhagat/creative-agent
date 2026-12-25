/**
 * Sign in with Google (OpenID Connect, authorization code with PKCE). Server only: reads
 * GOOGLE_CLIENT_SECRET. Asks only for the email address and keeps nothing from Google.
 */
import { createHash, randomBytes } from "node:crypto";

export const googleReady = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/** What this browser must still hold when it comes back. */
export type Trip = { state: string; nonce: string; verifier: string; to: string };

const random = () => randomBytes(32).toString("base64url");

export const newTrip = (to: string): Trip => ({ state: random(), nonce: random(), verifier: random(), to });

/** Must match an address registered with Google exactly. */
export function redirectUri(req: Request): string {
  const u = new URL(req.url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  return `${local ? "http" : "https"}://${u.host}/api/google/callback`;
}

export function googleUrl(req: Request, t: Trip): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: "openid email",
    state: t.state,
    nonce: t.nonce,
    code_challenge: createHash("sha256").update(t.verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Who Google says this is. Throws unless the answer is for this site and this trip. */
export async function whoFromGoogle(req: Request, code: string, t: Trip): Promise<{ sub: string; email: string }> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: redirectUri(req),
      grant_type: "authorization_code",
      code_verifier: t.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const b = (await r.json()) as { id_token?: string; error?: string };
  if (!r.ok || !b.id_token) throw new Error(`token ${r.status} ${b.error ?? ""}`);
  // It came straight from Google over TLS, so its signature needs no check (OpenID Connect Core 3.1.3.7).
  const c = JSON.parse(Buffer.from(b.id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
  const ours = (c.iss === "https://accounts.google.com" || c.iss === "accounts.google.com") && c.aud === process.env.GOOGLE_CLIENT_ID;
  if (!ours || c.nonce !== t.nonce || !(Number(c.exp) > Date.now() / 1000)) throw new Error("answer not for this sign-in");
  if (typeof c.sub !== "string" || !c.sub || typeof c.email !== "string" || c.email_verified !== true) throw new Error("no verified email");
  return { sub: c.sub, email: c.email.toLowerCase() };
}
