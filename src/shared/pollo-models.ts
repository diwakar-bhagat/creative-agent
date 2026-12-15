/**
 * The Pollo models a shot card can use, with prices from Pollo's API price list (2026-12-16).
 * The server prices a card from this table; the browser only shows it.
 */

export type ShotKind = "image" | "video";
export type PolloModelId = "nano-banana-2" | "gpt-image-2" | "seedance-2-0-fast";

export type PolloModel = {
  id: PolloModelId;
  label: string;
  kind: ShotKind;
  /** Path under https://pollo.ai/api/platform. */
  path: string;
  priceUsd: number;
  aspects: string[];
  /** Fixed inputs sent with every task; prompt and aspectRatio are added per shot. */
  input: Record<string, unknown>;
};

const IMAGE_ASPECTS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"];

export const POLLO_MODELS: Record<PolloModelId, PolloModel> = {
  "nano-banana-2": {
    id: "nano-banana-2",
    label: "Nano Banana 2",
    kind: "image",
    path: "/v1/generation/google/nano-banana-2/image",
    priceUsd: 0.067,
    aspects: IMAGE_ASPECTS,
    input: { resolution: "1K" },
  },
  "gpt-image-2": {
    id: "gpt-image-2",
    label: "GPT Image 2",
    kind: "image",
    path: "/v1/generation/openai/gpt-image-2/image",
    priceUsd: 0.0528,
    aspects: IMAGE_ASPECTS,
    input: { resolution: "1K", quality: "medium" },
  },
  "seedance-2-0-fast": {
    id: "seedance-2-0-fast",
    label: "Seedance 2.0 Fast",
    kind: "video",
    path: "/v1/generation/bytedance/seedance-2-0-fast/video",
    // 4 seconds at $0.0558 a second, 480p, no sound.
    priceUsd: 0.2232,
    aspects: ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"],
    input: { resolution: "480p", duration: 4, generateAudio: false, webSearch: false },
  },
};

export type PolloShot = { modelId: PolloModelId; prompt: string; aspect: string };

export const MAX_PROMPT = 4000;

export function modelsFor(kind: ShotKind): PolloModelId[] {
  return (Object.keys(POLLO_MODELS) as PolloModelId[]).filter((id) => POLLO_MODELS[id].kind === kind);
}

export function isPolloModel(id: unknown): id is PolloModelId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(POLLO_MODELS, id);
}

export function priceShots(shots: PolloShot[]): number {
  const total = shots.reduce((sum, s) => sum + POLLO_MODELS[s.modelId].priceUsd, 0);
  return Math.round(total * 10000) / 10000;
}

export function validShot(s: unknown): s is PolloShot {
  if (!s || typeof s !== "object") return false;
  const { modelId, prompt, aspect } = s as Record<string, unknown>;
  if (!isPolloModel(modelId) || typeof prompt !== "string" || typeof aspect !== "string") return false;
  const p = prompt.trim();
  return p.length > 0 && prompt.length <= MAX_PROMPT && POLLO_MODELS[modelId].aspects.includes(aspect);
}
