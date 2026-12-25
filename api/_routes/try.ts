/** Free pictures without a login: a few a day, then sign in. */
import { json, readSession, readTries, today, triesCookie } from "../_lib/auth.js";
import { FreeError, freeReady, makePicture } from "../_lib/free-picture.js";
import { body } from "../_lib/http.js";
import { FREE_A_DAY, FREE_MODELS, FREE_PROMPT_MAX, isFreeModel } from "../../src/shared/free-models.js";

/** The cookie can be cleared, so an address is also counted. More than one person may share it. */
const PER_ADDRESS = 6;
/** Visitors can't use up the whole allowance: the rest is for people who sign in. */
const VISITORS_A_DAY = 60;
// In this server's memory only. The hard stop is Cloudflare's own daily allowance.
let counts = { day: "", all: 0, by: new Map<string, number>() };

/** Tests only. */
export function resetFree(): void {
  counts = { day: "", all: 0, by: new Map() };
}

function todayCounts() {
  if (counts.day !== today()) counts = { day: today(), all: 0, by: new Map() };
  return counts;
}

export async function GET(req: Request): Promise<Response> {
  const signedIn = Boolean(readSession(req));
  const allowed = signedIn ? FREE_A_DAY.login : FREE_A_DAY.visitor;
  return json({ ready: freeReady(), signedIn, left: Math.max(0, allowed - readTries(req)) });
}

export async function POST(req: Request): Promise<Response> {
  if (!freeReady()) return json({ code: "unavailable" }, 503);
  const b = await body<{ prompt: string; model: string }>(req);
  const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
  if (!prompt || prompt.length > FREE_PROMPT_MAX || !isFreeModel(b.model)) return json({ code: "bad-prompt" }, 400);

  const signedIn = Boolean(readSession(req));
  if (FREE_MODELS[b.model].needsLogin && !signedIn) return json({ code: "sign-in" }, 401);
  const made = readTries(req);
  const allowed = signedIn ? FREE_A_DAY.login : FREE_A_DAY.visitor;
  if (made >= allowed) return json({ code: signedIn ? "daily-limit" : "sign-in" }, signedIn ? 429 : 401);

  const c = todayCounts();
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  if (!signedIn) {
    if (c.all >= VISITORS_A_DAY || (c.by.get(address) ?? 0) >= PER_ADDRESS) return json({ code: "sign-in" }, 401);
    // Counted before the work, so a burst sent at once can't slip past. Given back if nothing is made.
    c.all++;
    c.by.set(address, (c.by.get(address) ?? 0) + 1);
  }
  try {
    const picture = await makePicture(prompt, b.model);
    return json({ ...picture, left: allowed - made - 1 }, 200, { "set-cookie": triesCookie(made + 1) });
  } catch (e) {
    const code = e instanceof FreeError ? e.code : "unavailable";
    // A blocked prompt still used the safety check, so it keeps counting for the address.
    if (!signedIn && code !== "blocked") {
      c.all--;
      c.by.set(address, (c.by.get(address) ?? 1) - 1);
    }
    return json({ code }, code === "blocked" ? 422 : code === "used-up" ? 429 : 503);
  }
}
