/** Step one of a free picture: check the words and plan it. The ticket is what try.ts draws from. */
import { json, readSession } from "../../_lib/auth.js";
import { dbReady } from "../../_lib/db.js";
import { freeFailure, freeReady, planPicture } from "../../_lib/free-picture.js";
import { body } from "../../_lib/http.js";
import { seal } from "../../_lib/seal.js";
import { addressKey, take } from "../../_lib/usage.js";
import { FREE_PROMPT_MAX } from "../../../src/shared/free-models.js";

/** Plans a day, for one login or one visitor's address. */
const A_DAY = { login: 40, visitor: 20 };

export async function POST(req: Request): Promise<Response> {
  const s = readSession(req);
  if (!freeReady() || !(s || dbReady())) return json({ code: "unavailable" }, 503);
  const b = await body<{ prompt: string }>(req);
  const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
  if (!prompt || prompt.length > FREE_PROMPT_MAX) return json({ code: "bad-prompt" }, 400);
  try {
    if (dbReady() && (await take(`plan:${s ? s.ownerId : addressKey(req)}`, s ? A_DAY.login : A_DAY.visitor)) === null) {
      return json({ code: s ? "daily-limit" : "sign-in" }, s ? 429 : 401);
    }
    const { frame, ...plan } = await planPicture(prompt);
    return json({ ...plan, ticket: seal("plan", Buffer.from(frame)) });
  } catch (e) {
    const f = freeFailure(e);
    return json({ code: f.code }, f.status);
  }
}
