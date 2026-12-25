/** Step two of Google sign-in: check the answer belongs to this browser, then start the session. */
import { readCookie, readCookieSession, sessionCookie, startVouchedSession } from "../../_lib/auth.js";
import { googleReady, whoFromGoogle, type Trip } from "../../_lib/google.js";
import { goTo, TRIP, tripCookie } from "../../_lib/http.js";
import { unseal } from "../../_lib/seal.js";

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const held = unseal("google", readCookie(req.headers.get("cookie"), TRIP));
  const trip = held ? (JSON.parse(held.toString("utf8")) as Trip) : null;
  const done = tripCookie("");
  const failed = () => goTo(trip?.to === "/try" ? "/try?google=failed" : "/login?google=failed", [done]);
  if (!googleReady() || !trip || q.get("state") !== trip.state) return failed();
  if (q.get("error") === "access_denied") return goTo(trip.to, [done]);
  const code = q.get("code");
  if (!code) return failed();
  try {
    const { sub, email } = await whoFromGoogle(req, code, trip);
    return goTo(trip.to, [done, sessionCookie(startVouchedSession("google", sub, email, readCookieSession(req)))]);
  } catch (e) {
    console.error("google sign-in", (e as Error).message);
    return failed();
  }
}
