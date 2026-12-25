/**
 * Gives the browser a signed URL to PUT a file straight to fal storage, so file bytes
 * never pass through a function (Vercel caps a function body at 4.5 MB).
 * The endpoint and body match @fal-ai/client@1.11.0-alpha.4 src/storage.js initiateUpload.
 */
import { randomUUID } from "node:crypto";
import { overLimit, uploadKind } from "../../src/shared/limits.js";
import { authorizeChat, body, json } from "../_lib/http.js";

const INITIATE = "https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3";

export async function POST(req: Request): Promise<Response> {
  const b = await body<{ token: string; chat: string; fileName: string; contentType: string; size: number }>(req);
  const s = authorizeChat(req, b.chat, b.token);
  if (s instanceof Response) return s;
  const contentType = String(b.contentType ?? "");
  if (!uploadKind(contentType)) return json({ code: "unsupported" }, 415);
  const limitMb = overLimit(contentType, Number(b.size ?? 0));
  if (limitMb) return json({ code: "too-large", limitMb }, 413);
  const fileName = String(b.fileName ?? "upload").slice(0, 120);

  if (process.env.FAL_MODE === "mock") {
    // A deployment has nowhere to keep the file, and a mock run never reads it.
    if (process.env.VERCEL_ENV) return json({ keepLocal: true });
    const id = randomUUID();
    return json({ uploadUrl: `/api/uploads/mock-put?id=${id}`, fileUrl: `/api/uploads/mock-put?id=${id}` });
  }

  const r = await fetch(INITIATE, {
    method: "POST",
    headers: { authorization: `Key ${process.env.FAL_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ content_type: contentType, file_name: fileName }),
  });
  if (!r.ok) return json({ code: "upload-unavailable" }, 502);
  const { upload_url, file_url } = (await r.json()) as { upload_url: string; file_url: string };
  return json({ uploadUrl: upload_url, fileUrl: file_url });
}
