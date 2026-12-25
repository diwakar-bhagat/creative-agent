/** Opens a picture made before signing in. */
import { json, requireSession } from "../../_lib/auth.js";
import { mimeOf } from "../../_lib/free-picture.js";
import { body } from "../../_lib/http.js";
import { refOf } from "../../_lib/preview.js";
import { unseal } from "../../_lib/seal.js";

export async function POST(req: Request): Promise<Response> {
  const s = requireSession(req);
  if (s instanceof Response) return s;
  const bytes = unseal("picture", (await body<{ sealed: string }>(req)).sealed);
  if (!bytes) return json({ code: "bad-lock" }, 400);
  const image = bytes.toString("base64");
  return json({ image, mimeType: mimeOf(image), ref: refOf(image) });
}
