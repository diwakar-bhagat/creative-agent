/** One free picture from Cloudflare Workers AI. Server only: reads CLOUDFLARE_API_TOKEN. */
import { FREE_MODELS, type FreeModel } from "../../src/shared/free-models.js";

const GUARD = "@cf/meta/llama-guard-3-8b";

export type FreeCode = "blocked" | "used-up" | "busy" | "unavailable";
export class FreeError extends Error {
  constructor(readonly code: FreeCode) {
    super(code);
  }
}

export const freeReady = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);

type Reply = { result?: { response?: string; image?: string }; errors?: { code?: number }[] };

async function run(model: string, body: FormData | string, ms: number): Promise<NonNullable<Reply["result"]>> {
  let r: Response;
  let b: Reply;
  try {
    r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, ...(typeof body === "string" ? { "content-type": "application/json" } : {}) },
      body,
      signal: AbortSignal.timeout(ms),
    });
    b = (await r.json()) as Reply;
  } catch {
    throw new FreeError("busy");
  }
  if (r.ok && b.result) return b.result;
  const code = b.errors?.[0]?.code;
  // developers.cloudflare.com/workers-ai/platform/errors: 3036 daily allowance used, 3040 out of capacity.
  if (code === 3036) throw new FreeError("used-up");
  if (code === 3040 || r.status === 429 || r.status >= 500) throw new FreeError("busy");
  console.error("free picture failed", r.status, code);
  throw new FreeError("unavailable");
}

/** Checks the words first: this is open to anyone. If the check can't answer, nothing is made. */
export async function makePicture(prompt: string, model: FreeModel): Promise<{ image: string; mimeType: string }> {
  const verdict = await run(GUARD, JSON.stringify({ messages: [{ role: "user", content: `Make this picture: ${prompt}` }], temperature: 0 }), 15_000);
  if (verdict.response?.trim().toLowerCase() !== "safe") throw new FreeError("blocked");

  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", "1024");
  form.append("height", "768");
  const { image } = await run(FREE_MODELS[model].id, form, 60_000);
  if (!image) throw new FreeError("unavailable");
  return { image, mimeType: image.startsWith("iVBOR") ? "image/png" : image.startsWith("UklG") ? "image/webp" : "image/jpeg" };
}
