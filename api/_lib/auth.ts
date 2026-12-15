/**
 * Invite session, chat ownership and the daily run limit.
 * Everything lives in one signed cookie: good enough against a curious reviewer,
 * not against someone who clears cookies. The real ceiling is the fal cost cap.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type Session = {
  ownerId: string;
  day: string;
  runs: number;
  activeResponseId?: string;
  /** The last response sent in Guided mode: only its plan may wait for a priced approval. */
  guidedResponseId?: string;
  /** Shot cards this session has run on Pollo ("responseId:inputRequestId"), newest last. */
  polloShots?: string[];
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

export function readSession(req: Request): Session | null {
  const raw = readCookie(req.headers.get("cookie"), COOKIE);
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig || !safeEqual(sig, mac(`session:${body}`))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session;
    return typeof s.ownerId === "string" && typeof s.runs === "number" ? s : null;
  } catch {
    return null;
  }
}

export function sessionCookie(s: Session): string {
  const secure = process.env.VERCEL_ENV || process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${signSession(s)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`;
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

export function checkInvite(code: string): boolean {
  const wanted = code.trim().toLowerCase();
  if (!wanted) return false;
  const codes = (process.env.INVITE_CODES ?? "")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  return codes.some((c) => safeEqual(c, wanted));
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

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
