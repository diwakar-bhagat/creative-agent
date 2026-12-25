/** Small helpers shared by the route files. */
import { json, mayRun, readSession, requireSession, verifyChatToken, type Session } from "./auth.js";

export { json };

/** Path segments after /api, e.g. /api/chats/abc/messages → ["chats","abc","messages"]. */
export function segments(req: Request): string[] {
  const path = new URL(req.url).pathname.replace(/^\/api\/?/, "");
  return path.split("/").filter(Boolean).map(decodeURIComponent);
}

export async function body<T>(req: Request): Promise<Partial<T>> {
  try {
    return ((await req.json()) ?? {}) as Partial<T>;
  } catch {
    return {};
  }
}

/** Holds a Google sign-in in progress. */
export const TRIP = "ca_google";
export function tripCookie(value: string): string {
  const secure = process.env.VERCEL_ENV || process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${TRIP}=${value}; Path=/api/google; HttpOnly; SameSite=Lax; Max-Age=${value ? 600 : 0}${secure}`;
}

/** This site as a browser names it: https, except on this computer. */
export function siteOrigin(req: Request): string {
  const u = new URL(req.url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  return `${local ? "http" : "https"}://${u.host}`;
}

export function goTo(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 302, headers });
}

export const notFound = () => json({ code: "not-found" }, 404);

/** Session plus a valid chat token for this owner, or the error Response to return. */
export function authorizeChat(req: Request, chatId: string | undefined, token: string | null | undefined): Session | Response {
  const s = requireSession(req);
  if (s instanceof Response) return s;
  if (!chatId || !verifyChatToken(s.ownerId, chatId, token)) return notFound();
  if (!mayRun(s)) return json({ code: "not-open" }, 403);
  return s;
}

export function isNotFound(e: unknown): boolean {
  const err = e as { status?: number; message?: string };
  return err?.status === 404 || err?.message === "not-found";
}

/** Map an upstream failure to a code the browser understands. */
export function upstreamError(e: unknown): { status: number; code: string; message: string } {
  const err = e as { status?: number; message?: string };
  const msg = err?.message ?? "Unknown error";
  if (/credit|balance|billing|payment|insufficient|quota/i.test(msg) || err?.status === 402) {
    return { status: 402, code: "out-of-credit", message: msg };
  }
  if (err?.status === 401 || err?.status === 403) return { status: 502, code: "agent-key", message: msg };
  if (isNotFound(e)) return { status: 404, code: "not-found", message: msg };
  return { status: 502, code: "upstream", message: msg };
}

export { readSession };
