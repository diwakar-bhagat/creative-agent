/** A next move on a free picture: the same picture at night, closer, and so on. Counts as one of the day's pictures. */
import { json, requireSession } from "../../_lib/auth.js";
import { dbReady } from "../../_lib/db.js";
import { freeFailure, freeReady, makePicture, pictureKey } from "../../_lib/free-picture.js";
import { body } from "../../_lib/http.js";
import { refOf } from "../../_lib/preview.js";
import { unseal } from "../../_lib/seal.js";
import { giveBack, take } from "../../_lib/usage.js";
import { FREE_A_DAY } from "../../../src/shared/free-models.js";
import { isMove, type Move } from "../../../src/shared/moves.js";

const SAME = "Keep the same subject, its shape, materials and colours.";
const WORDS: Record<Move, string> = {
  night: `The same scene as the reference picture, at night: dark blue surroundings, with a warm lamp shining on the main subject so all of it is bright and clear. ${SAME} Keep the framing.`,
  closer: `A close-up of the main subject of the reference picture, filling the frame, shallow depth of field. ${SAME}`,
  angle: `The subject of the reference picture photographed from a clearly different camera angle. ${SAME}`,
  setting: `The subject of the reference picture in a new setting that suits it. ${SAME}`,
  light: `The subject of the reference picture in soft early morning light, with a new arrangement around it. ${SAME}`,
};

export async function POST(req: Request): Promise<Response> {
  const s = requireSession(req);
  if (s instanceof Response) return s;
  if (!freeReady() || !dbReady()) return json({ code: "unavailable" }, 503);
  const b = await body<{ ref: string; move: string }>(req);
  // Only a picture this server made: anyone's own photo would need its own safety check.
  const from = unseal("ref", b.ref);
  if (!from || !isMove(b.move)) return json({ code: "bad-move" }, 400);
  let made: number | null = null;
  try {
    made = await take(pictureKey(s), FREE_A_DAY.login);
    if (made === null) return json({ code: "daily-limit" }, 429);
    const picture = await makePicture(WORDS[b.move], "fast", from);
    return json({ ...picture, ref: refOf(picture.image), left: FREE_A_DAY.login - made });
  } catch (e) {
    if (made !== null) await giveBack(pictureKey(s)).catch(() => {});
    const f = freeFailure(e);
    return json({ code: f.code }, f.status);
  }
}
