/** Step one of Google sign-in: remember this browser, then hand over to Google. */
import { googleReady, googleUrl, newTrip } from "../_lib/google.js";
import { goTo, tripCookie } from "../_lib/http.js";
import { seal } from "../_lib/seal.js";

/** Only these pages may be returned to, so a link can't send people to another site. */
const PAGES = ["/", "/try"];

export async function GET(req: Request): Promise<Response> {
  if (!googleReady()) return goTo("/login?google=failed");
  const to = new URL(req.url).searchParams.get("to") ?? "/";
  const trip = newTrip(PAGES.includes(to) ? to : "/");
  return goTo(googleUrl(req, trip), [tripCookie(seal("google", Buffer.from(JSON.stringify(trip))))]);
}
