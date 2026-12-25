import { checkLogin, json, readCookieSession, readSession, sessionCookie, startSession, startVouchedSession, type Session } from "../_lib/auth.js";
import { freeReady } from "../_lib/free-picture.js";
import { body } from "../_lib/http.js";
import { emailReady, emailSignIn } from "../_lib/neon-auth.js";
import { validEmail } from "../../src/shared/account-rules.js";

const MAX_TRIES = 10;
/** Across every login ID one address tries. */
const MAX_TRIES_ADDRESS = 40;
const MAX_KEYS = 5000;
const WINDOW_MS = 15 * 60_000;
/** Wrong tries per address and login. In this server's memory only: it slows guessing, it can't stop it. */
const tries = new Map<string, { count: number; until: number }>();

/** Tests only. */
export function resetAttempts(): void {
  tries.clear();
}

/** Sign in with a login ID or an email, and a password. Signing back in keeps the day's run count. */
export async function POST(req: Request): Promise<Response> {
  const { login, password } = await body<{ login: string; password: string }>(req);
  if (typeof login !== "string" || typeof password !== "string" || login.length > 100 || password.length > 200) {
    return json({ code: "bad-login" }, 401);
  }
  // Vercel sets this header itself, so a visitor can't choose it there.
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  const mine = `${address}|${login.trim().toLowerCase()}`;
  if (triesOf(mine) >= MAX_TRIES || triesOf(address) >= MAX_TRIES_ADDRESS) return json({ code: "too-many" }, 429);
  // Counted before the check, so a burst sent at once can't slip past the limit. A good login clears it.
  count(mine);
  count(address);

  const before = readCookieSession(req);
  const email = login.trim().toLowerCase();
  let next: Session | null = null;
  try {
    // Our own logins first, so they never depend on Neon Auth.
    const who = await checkLogin(login, password);
    if (who) next = startSession(who.id, before, who.made);
    else if (emailReady() && validEmail(email)) {
      const user = await emailSignIn(req, email, password);
      if (user) next = startVouchedSession("neon", user.id, user.email, before);
    }
  } catch (e) {
    console.error("sign-in", (e as Error).message);
    return json({ code: "unavailable" }, 503);
  }
  if (!next) return json({ code: "bad-login" }, 401);
  tries.delete(mine);
  tries.delete(address);
  return new Response(null, { status: 204, headers: { "set-cookie": sessionCookie(next) } });
}

function triesOf(key: string): number {
  const t = tries.get(key);
  return t && t.until > Date.now() ? t.count : 0;
}

function count(key: string): void {
  const now = Date.now();
  if (tries.size >= MAX_KEYS) for (const [k, t] of tries) if (t.until <= now) tries.delete(k);
  // Still full of live entries: forget the oldest, so memory stays bounded.
  if (tries.size >= MAX_KEYS) tries.delete(tries.keys().next().value!);
  const t = tries.get(key);
  tries.set(key, t && t.until > now ? { count: t.count + 1, until: t.until } : { count: 1, until: now + WINDOW_MS });
}

/** Who is signed in and the mode, or 401. */
export async function GET(req: Request): Promise<Response> {
  const s = readSession(req);
  if (!s) return json({ code: "no-session" }, 401);
  return json({ mode: process.env.FAL_MODE === "mock" ? "mock" : "live", login: s.login, ...(freeReady() ? { free: true } : {}) });
}

/** Sign out. */
export async function DELETE(req: Request): Promise<Response> {
  const s = readCookieSession(req);
  return new Response(null, { status: 204, headers: s ? { "set-cookie": sessionCookie({ ...s, signedOut: true }) } : {} });
}
