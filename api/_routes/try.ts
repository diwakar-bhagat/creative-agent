/**
 * Free pictures. A visitor's picture is really made, but they get a tiny preview and a locked
 * copy; try/open.ts opens it after they sign in. try/plan.ts comes first and checks the words.
 */
import { json, readSession, readTries, triesCookie, type Session } from "../_lib/auth.js";
import { dbReady } from "../_lib/db.js";
import { freeFailure, freeReady, makePicture, pictureKey } from "../_lib/free-picture.js";
import { googleReady } from "../_lib/google.js";
import { body } from "../_lib/http.js";
import { emailReady } from "../_lib/neon-auth.js";
import { refOf, tinyPreview } from "../_lib/preview.js";
import { seal, unseal } from "../_lib/seal.js";
import { addressKey, giveBack, take, used } from "../_lib/usage.js";
import { FREE_A_DAY, FREE_MODELS, isFreeModel } from "../../src/shared/free-models.js";

/** The cookie can be cleared, so an address is also counted. More than one person may share it. */
const PER_ADDRESS = 6;
/** Visitors can't use up the whole allowance: the rest is for people who sign in. */
const VISITORS_A_DAY = 60;

/** A visitor needs the database: without accounts they could never open their picture. */
const isOpen = (s: Session | null) => freeReady() && (Boolean(s) || dbReady());

/** With no database, a login's count falls back to the cookie. */
const madeToday = async (req: Request, s: Session | null) => (s && dbReady() ? used(pictureKey(s)) : readTries(req));

export async function GET(req: Request): Promise<Response> {
  const s = readSession(req);
  const allowed: number = s ? FREE_A_DAY.login : FREE_A_DAY.visitor;
  let made = allowed;
  let ready = isOpen(s);
  try {
    made = await madeToday(req, s);
  } catch {
    ready = false;
  }
  return json({ ready, signedIn: Boolean(s), accounts: dbReady(), google: googleReady(), email: emailReady() && dbReady(), left: Math.max(0, allowed - made), ...(process.env.FAL_MODE === "mock" ? { demoChat: true } : {}) });
}

export async function POST(req: Request): Promise<Response> {
  const s = readSession(req);
  if (!isOpen(s)) return json({ code: "unavailable" }, 503);
  const b = await body<{ ticket: string; model: string }>(req);
  const frame = unseal("plan", b.ticket)?.toString("utf8");
  if (!frame || !isFreeModel(b.model)) return json({ code: "bad-plan" }, 400);
  if (FREE_MODELS[b.model].needsLogin && !s) return json({ code: "sign-in" }, 401);

  const allowed: number = s ? FREE_A_DAY.login : FREE_A_DAY.visitor;
  const full = () => json({ code: s ? "daily-limit" : "sign-in" }, s ? 429 : 401);
  const limits: [string, number][] = !dbReady() ? [] : s ? [[pictureKey(s), allowed]] : [[`visitor:${addressKey(req)}`, PER_ADDRESS], ["visitors", VISITORS_A_DAY]];
  // Counted before the work, so a burst sent at once can't slip past. Given back if nothing is made.
  const taken: string[] = [];
  const undo = () => Promise.all(taken.map(giveBack)).catch(() => {});
  try {
    const before = readTries(req);
    if ((!s || !dbReady()) && before >= allowed) return full();
    let made = before + 1;
    for (const [key, max] of limits) {
      const n = await take(key, max);
      if (n === null) {
        await undo();
        return full();
      }
      taken.push(key);
      if (s) made = n;
    }
    const picture = await makePicture(frame, b.model);
    const left = allowed - made;
    if (s) return json({ ...picture, ref: refOf(picture.image), left }, 200, dbReady() ? {} : { "set-cookie": triesCookie(made) });
    const bytes = Buffer.from(picture.image, "base64");
    return json({ locked: { preview: tinyPreview(bytes), sealed: seal("picture", bytes) }, left }, 200, { "set-cookie": triesCookie(made) });
  } catch (e) {
    await undo();
    const f = freeFailure(e);
    return json({ code: f.code }, f.status);
  }
}
