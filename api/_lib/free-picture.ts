/** One free picture from Cloudflare Workers AI. Server only: reads CLOUDFLARE_API_TOKEN. */
import { FREE_MODELS, type FreeModel } from "../../src/shared/free-models.js";

const GUARD = "@cf/meta/llama-guard-3-8b";
const PLANNER = "@cf/meta/llama-3.1-8b-instruct-fp8-fast";
const PLANNER_RULES = `You plan one still picture for a creative studio. Reply with JSON only: {"title": string, "video": boolean, "steps": [string, string, string], "frame": string}.
title: a short name for the piece, at most 6 words. video: true if they asked for a video. steps: what you will do for the subject, the light and the framing, one short line each, at most 9 words, starting with a verb. frame: a vivid description of the single still picture, at most 60 words; for a video, its opening frame. No brand names, no real people, no text in the picture.`;

export type FreeCode = "blocked" | "used-up" | "busy" | "unavailable";
export class FreeError extends Error {
  constructor(readonly code: FreeCode) {
    super(code);
  }
}

export const freeReady = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);

type Reply = { result?: { response?: unknown; image?: string }; errors?: { code?: number }[] };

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

export type Plan = { title: string; video: boolean; steps: string[]; frame: string };

const line = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The planner's JSON, or a plain plan from the person's own words when it isn't usable. */
function toPlan(prompt: string, reply: unknown): Plan {
  let p = reply as Partial<Plan> | null;
  if (typeof reply === "string") {
    try {
      p = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)) as Partial<Plan>;
    } catch {
      p = null;
    }
  }
  const title = line(p?.title, 60);
  const frame = line(p?.frame, 600);
  const steps = Array.isArray(p?.steps) ? p.steps.map((s) => line(s, 90)).filter(Boolean).slice(0, 3) : [];
  if (!title || !frame || steps.length < 3) {
    const words = prompt.split(/\s+/).slice(0, 6).join(" ").slice(0, 60);
    return { title: words[0].toUpperCase() + words.slice(1), video: false, steps: ["Follow your words", "Light the subject", "Frame it wide"], frame: prompt };
  }
  const video = p?.video === true;
  // Someone who already described the picture gets that picture, not a rewrite of it.
  return { title, video, steps, frame: !video && prompt.length >= 60 ? prompt : frame };
}

/** Plans the picture, then checks the words and the plan together: this is open to anyone. No answer, no plan. */
export async function planPicture(prompt: string): Promise<Plan> {
  const { response } = await run(
    PLANNER,
    JSON.stringify({ messages: [{ role: "system", content: PLANNER_RULES }, { role: "user", content: prompt }], max_tokens: 400, temperature: 0.6 }),
    20_000,
  );
  const plan = toPlan(prompt, response);
  const all = [prompt, plan.title, ...plan.steps, plan.frame].join("\n");
  const verdict = await run(GUARD, JSON.stringify({ messages: [{ role: "user", content: `Make this picture: ${all}` }], temperature: 0 }), 15_000);
  if (typeof verdict.response !== "string" || verdict.response.trim().toLowerCase() !== "safe") throw new FreeError("blocked");
  return plan;
}

/** What a login's pictures are counted under. */
export const pictureKey = (s: { ownerId: string }) => `picture:${s.ownerId}`;

/** Draws a picture, from another one if `from` is given. The words must be planPicture's, which checked them, or our own. */
export async function makePicture(frame: string, model: FreeModel, from?: Buffer): Promise<{ image: string; mimeType: string }> {
  const form = new FormData();
  form.append("prompt", frame);
  form.append("width", "1024");
  form.append("height", "768");
  if (from) form.append("input_image_0", new Blob([new Uint8Array(from)], { type: "image/jpeg" }), "reference.jpg");
  const { image } = await run(FREE_MODELS[model].id, form, 60_000);
  if (!image) throw new FreeError("unavailable");
  return { image, mimeType: mimeOf(image) };
}

export const mimeOf = (base64: string) => (base64.startsWith("iVBOR") ? "image/png" : base64.startsWith("UklG") ? "image/webp" : "image/jpeg");

/** The answer for a failure while planning or drawing. */
export function freeFailure(e: unknown): { code: FreeCode; status: number } {
  if (!(e instanceof FreeError)) console.error("free picture", (e as Error).message);
  const code = e instanceof FreeError ? e.code : "unavailable";
  return { code, status: code === "blocked" ? 422 : code === "used-up" ? 429 : 503 };
}
