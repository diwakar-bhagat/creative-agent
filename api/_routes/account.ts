/** Sign up: a login ID and a password, nothing else. */
import { createAccount, json, sessionCookie, startSession } from "../_lib/auth.js";
import { dbReady } from "../_lib/db.js";
import { body } from "../_lib/http.js";
import { addressKey, take } from "../_lib/usage.js";
import { PASSWORD_MAX, PASSWORD_MIN, validLogin } from "../../src/shared/account-rules.js";

/** Tries a day from one address, taken names included. More than one person may share it. */
const PER_ADDRESS = 10;

export async function POST(req: Request): Promise<Response> {
  const { login, password } = await body<{ login: string; password: string }>(req);
  const id = typeof login === "string" ? login.trim().toLowerCase() : "";
  if (!validLogin(id)) return json({ code: "bad-id" }, 400);
  if (typeof password !== "string" || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return json({ code: "short-password" }, 400);
  if (!dbReady()) return json({ code: "unavailable" }, 503);
  try {
    if ((await take(`signup:${addressKey(req)}`, PER_ADDRESS)) === null) return json({ code: "too-many" }, 429);
    if (!(await createAccount(id, password))) return json({ code: "taken" }, 409);
  } catch (e) {
    console.error("sign-up: database", (e as Error).message);
    return json({ code: "unavailable" }, 503);
  }
  return new Response(null, { status: 204, headers: { "set-cookie": sessionCookie(startSession(id, null, true)) } });
}
