/** Sign up: a login ID or an email, and a password. */
import { createAccount, json, sessionCookie, startSession, startVouchedSession, type Session } from "../_lib/auth.js";
import { dbReady } from "../_lib/db.js";
import { body } from "../_lib/http.js";
import { emailReady, emailSignUp } from "../_lib/neon-auth.js";
import { addressKey, take } from "../_lib/usage.js";
import { EMAIL_PASSWORD_MAX, PASSWORD_MAX, PASSWORD_MIN, validEmail, validLogin } from "../../src/shared/account-rules.js";

/** Tries a day from one address, taken names included. More than one person may share it. */
const PER_ADDRESS = 10;

export async function POST(req: Request): Promise<Response> {
  const { login, password } = await body<{ login: string; password: string }>(req);
  const id = typeof login === "string" ? login.trim().toLowerCase() : "";
  const email = emailReady() && id.includes("@");
  if (email && !validEmail(id)) return json({ code: "bad-email" }, 400);
  if (!email && !validLogin(id)) return json({ code: "bad-id" }, 400);
  if (typeof password !== "string" || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return json({ code: "short-password" }, 400);
  if (email && password.length > EMAIL_PASSWORD_MAX) return json({ code: "long-password" }, 400);
  if (!dbReady()) return json({ code: "unavailable" }, 503);
  let next: Session;
  try {
    if ((await take(`signup:${addressKey(req)}`, PER_ADDRESS)) === null) return json({ code: "too-many" }, 429);
    if (email) {
      const user = await emailSignUp(req, id, password);
      if (!user) return json({ code: "taken" }, 409);
      next = startVouchedSession("neon", user.id, user.email, null);
    } else {
      if (!(await createAccount(id, password))) return json({ code: "taken" }, 409);
      next = startSession(id, null, true);
    }
  } catch (e) {
    console.error("sign-up", (e as Error).message);
    return json({ code: "unavailable" }, 503);
  }
  return new Response(null, { status: 204, headers: { "set-cookie": sessionCookie(next) } });
}
