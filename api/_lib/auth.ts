/**
 * Logins, chat ownership and the daily run limit.
 * Logins come from LOGINS (added by the owner) or the accounts table (people who signed up),
 * both as salted scrypt hashes, never passwords. Email accounts are kept by Neon Auth (neon-auth.ts). The session is one signed cookie, so the run count resets for someone who clears cookies: the real ceiling on spending
 * is the cost cap on every run.
 */
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { dbReady, query } from "./db.js";

/** Off the main thread, so a sign-in never pauses the live streams this server is sending. */
const derive = promisify(scrypt) as (password: string, salt: string, length: number) => Promise<Buffer>;

export type Session = {
  login: string;
  ownerId: string;
  /** When they signed in (ms). The server ends the session 30 days later, whatever the browser does. */
  since: number;
  /** Tied to the password: changing it ends every session that used the old one. */
  proof: string;
  /** They signed up themselves, with a password, an email or Google. The signature is enough: a new password doesn't end sessions already open. */
  made?: true;
  day: string;
  runs: number;
  activeResponseId?: string;
  /** The last response sent in Guided mode: only its plan may wait for a priced approval. */
  guidedResponseId?: string;
  /** Shot cards this session has run on Pollo ("responseId:inputRequestId"), newest last. */
  polloShots?: string[];
  /** Signed out: opens nothing, but keeps the day's run count for when they sign back in. */
  signedOut?: true;
};

export const COOKIE = "ca_session";
export const DAILY_RUNS = 5;
const MAX_AGE = 60 * 60 * 24 * 30;

function secret(): string {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return s;
}

function mac(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function signSession(s: Session): string {
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${body}.${mac(`session:${body}`)}`;
}

function proofFor(login: string): string | null {
  const known = logins().get(login);
  return known ? mac(`login:${login}:${known.hash}`) : null;
}

/** A session for a login whose password was just checked. The same person's run count carries over. */
export function startSession(login: string, before: Session | null = null, made = false): Session {
  const { signedOut: _, ...kept }: Session =
    before?.login === login && Boolean(before.made) === made
      ? before
      : // The prefix keeps a sign-up apart from an added login of the same name.
        { login, ownerId: ownerIdFor(made ? `made:${login}` : login), day: today(), runs: 0, since: 0, proof: "", ...(made ? { made } : {}) };
  return { ...kept, since: Date.now(), proof: made ? "" : (proofFor(login) ?? "") };
}

/** A session for someone Google or Neon Auth vouched for. Their owner ID comes from the lasting ID there, not the email. */
export function startVouchedSession(by: "google" | "neon", id: string, email: string, before: Session | null): Session {
  const ownerId = ownerIdFor(`${by}:${id}`);
  const { signedOut: _, ...kept }: Session = before?.ownerId === ownerId ? before : { login: email, ownerId, day: today(), runs: 0, since: 0, proof: "", made: true };
  return { ...kept, login: email, since: Date.now() };
}

/** The cookie's session if it is still good: signed in, with a login that still exists. */
export function readSession(req: Request): Session | null {
  const s = readCookieSession(req);
  if (!s || s.signedOut || !(Date.now() - s.since < MAX_AGE * 1000)) return null;
  if (s.made) return s;
  const proof = proofFor(s.login);
  return proof && typeof s.proof === "string" && safeEqual(s.proof, proof) ? s : null;
}

/** The signed cookie as it is, signed out or not. Only signing in and out may use this. */
export function readCookieSession(req: Request): Session | null {
  const raw = readCookie(req.headers.get("cookie"), COOKIE);
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig || !safeEqual(sig, mac(`session:${body}`))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session;
    return typeof s.login === "string" && typeof s.ownerId === "string" && typeof s.runs === "number" ? s : null;
  } catch {
    return null;
  }
}

export function sessionCookie(s: Session): string {
  const secure = process.env.VERCEL_ENV || process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${signSession(s)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`;
}

const TRIES = "ca_free";

/** Free pictures made today, from a signed cookie. A broken or old cookie counts as none. */
export function readTries(req: Request): number {
  const [day, n, sig] = (readCookie(req.headers.get("cookie"), TRIES) ?? "").split(".");
  if (day !== today() || !n || !sig || !safeEqual(sig, mac(`free:${day}:${n}`))) return 0;
  return Number(n) || 0;
}

export function triesCookie(n: number): string {
  const day = today();
  const secure = process.env.VERCEL_ENV || process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${TRIES}=${day}.${n}.${mac(`free:${day}:${n}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`;
}

export function chatToken(ownerId: string, conversationId: string): string {
  return mac(`chat:${ownerId}:${conversationId}`);
}

export function verifyChatToken(ownerId: string, conversationId: string, token: string | null | undefined): boolean {
  if (!token) return false;
  return safeEqual(token, chatToken(ownerId, conversationId));
}

/** Proves a Pollo task was started by this owner, so only they can read its status. */
export function taskTicket(ownerId: string, taskId: string): string {
  return mac(`task:${ownerId}:${taskId}`);
}

export function verifyTaskTicket(ownerId: string, taskId: string, ticket: string | null | undefined): boolean {
  if (!ticket) return false;
  return safeEqual(ticket, taskTicket(ownerId, taskId));
}

export function today(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function takeRun(
  s: Session,
  day: string,
): { ok: true; next: Session } | { ok: false; reason: "daily-limit" } {
  const runs = s.day === day ? s.runs : 0;
  if (runs >= DAILY_RUNS) return { ok: false, reason: "daily-limit" };
  return { ok: true, next: { ...s, day, runs: runs + 1 } };
}

/** "salt:hash", both base64url. This is what LOGINS stores after "id:". */
export async function hashPassword(password: string, salt = randomBytes(16).toString("base64url")): Promise<string> {
  return `${salt}:${(await derive(password, salt, 32)).toString("base64url")}`;
}

/** LOGINS is "id:salt:hash" entries separated by commas. Broken entries are ignored. */
function logins(): Map<string, { salt: string; hash: string }> {
  const out = new Map<string, { salt: string; hash: string }>();
  for (const entry of (process.env.LOGINS ?? "").split(",")) {
    // Pasting the whole line from .env.local, or quotes around it, is an easy mistake to make.
    const [id, salt, hash] = entry.replace(/["'\s]/g, "").replace(/^LOGINS=/i, "").split(":");
    if (id && salt && hash) out.set(id.toLowerCase(), { salt, hash });
  }
  return out;
}

/**
 * Who this is if the password is right, else null. Added logins come first and need no database.
 * Throws if the login could be an account and the database can't answer.
 */
export async function checkLogin(login: string, password: string): Promise<{ id: string; made: boolean } | null> {
  const id = login.trim().toLowerCase();
  const added = logins().get(id);
  let known = added;
  if (!known && id && dbReady()) {
    const [salt, hash] = String((await query("select hash from accounts where login = $1", [id]))[0]?.hash ?? "").split(":");
    if (salt && hash) known = { salt, hash };
  }
  // Hash even when the login is unknown, so the time taken doesn't say which logins exist.
  const [, got] = (await hashPassword(password, known?.salt ?? "no-such-login")).split(":");
  return known && safeEqual(got, known.hash) ? { id, made: !added } : null;
}

/** Makes an account. False if the login ID is taken. */
export async function createAccount(login: string, password: string): Promise<boolean> {
  if (logins().has(login)) return false;
  if ((await query("select 1 from accounts where login = $1", [login])).length) return false;
  const rows = await query("insert into accounts (login, hash) values ($1, $2) on conflict (login) do nothing returning login", [login, await hashPassword(password)]);
  return rows.length === 1;
}

/** While runs cost real money, only logins the owner added may start one. */
export const mayRun = (s: Session) => !s.made || process.env.FAL_MODE === "mock";

/** The same login always owns the same chats, on any browser and after signing out. */
export function ownerIdFor(login: string): string {
  return mac(`owner:${login}`);
}

export function requireSession(req: Request): Session | Response {
  return readSession(req) ?? json({ code: "no-session" }, 401);
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
