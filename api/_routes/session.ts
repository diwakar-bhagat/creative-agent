import { randomUUID } from "node:crypto";
import { checkInvite, json, readSession, sessionCookie, today } from "../_lib/auth.js";
import { body } from "../_lib/http.js";

/** Exchange an invite code for a session cookie. Re-entering a code keeps the day's run count. */
export async function POST(req: Request): Promise<Response> {
  const { code } = await body<{ code: string }>(req);
  if (typeof code !== "string" || !checkInvite(code)) return json({ code: "bad-invite" }, 401);
  const s = readSession(req) ?? { ownerId: randomUUID(), day: today(), runs: 0 };
  return new Response(null, { status: 204, headers: { "set-cookie": sessionCookie(s) } });
}

/** 200 with the mode when the browser has a session, 401 otherwise. */
export async function GET(req: Request): Promise<Response> {
  if (!readSession(req)) return json({ code: "no-session" }, 401);
  return json({ mode: process.env.FAL_MODE === "mock" ? "mock" : "live" });
}
