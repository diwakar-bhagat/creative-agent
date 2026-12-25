/** A forgotten password, for accounts made with an email. POST sends a code; PUT uses it. */
import { json } from "../_lib/auth.js";
import { dbReady } from "../_lib/db.js";
import { body } from "../_lib/http.js";
import { emailReady, resetPassword, sendResetCode } from "../_lib/neon-auth.js";
import { addressKey, hashKey, take } from "../_lib/usage.js";
import { EMAIL_PASSWORD_MAX, PASSWORD_MIN, validEmail } from "../../src/shared/account-rules.js";

/** A day. The second stops anyone from filling a stranger's inbox. */
const SENDS_PER_ADDRESS = 10;
const SENDS_PER_EMAIL = 5;
const TRIES_PER_ADDRESS = 30;

const unavailable = (e?: unknown) => {
  if (e) console.error("reset", (e as Error).message);
  return json({ code: "unavailable" }, 503);
};
const emailOf = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

export async function POST(req: Request): Promise<Response> {
  const email = emailOf((await body<{ email: string }>(req)).email);
  if (!validEmail(email)) return json({ code: "bad-email" }, 400);
  if (!emailReady() || !dbReady()) return unavailable();
  try {
    if ((await take(`reset:${addressKey(req)}`, SENDS_PER_ADDRESS)) === null) return json({ code: "too-many" }, 429);
    if ((await take(`reset-to:${hashKey(email)}`, SENDS_PER_EMAIL)) === null) return json({ code: "too-many" }, 429);
    await sendResetCode(req, email);
  } catch (e) {
    return unavailable(e);
  }
  return new Response(null, { status: 204 });
}

export async function PUT(req: Request): Promise<Response> {
  const b = await body<{ email: string; code: string; password: string }>(req);
  const email = emailOf(b.email);
  const code = typeof b.code === "string" ? b.code.replace(/\s/g, "") : "";
  if (!validEmail(email) || !/^\d{4,10}$/.test(code)) return json({ code: "bad-code" }, 400);
  if (typeof b.password !== "string" || b.password.length < PASSWORD_MIN) return json({ code: "short-password" }, 400);
  if (b.password.length > EMAIL_PASSWORD_MAX) return json({ code: "long-password" }, 400);
  if (!emailReady() || !dbReady()) return unavailable();
  try {
    if ((await take(`reset-try:${addressKey(req)}`, TRIES_PER_ADDRESS)) === null) return json({ code: "too-many" }, 429);
    if (!(await resetPassword(req, email, code, b.password))) return json({ code: "bad-code" }, 400);
  } catch (e) {
    return unavailable(e);
  }
  return new Response(null, { status: 204 });
}
