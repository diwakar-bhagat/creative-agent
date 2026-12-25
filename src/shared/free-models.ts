/** The free pictures anyone can try. They run on Cloudflare Workers AI's daily free allowance. */
export const FREE_MODELS = {
  // units: Cloudflare's neurons for one 1024x768 picture (at most a megapixel), of 10,000 free a day.
  fast: { label: "Fast", name: "FLUX.2 klein 4B", id: "@cf/black-forest-labs/flux-2-klein-4b", units: 105, needsLogin: false },
  sharper: { label: "Sharper", name: "FLUX.2 klein 9B", id: "@cf/black-forest-labs/flux-2-klein-9b", units: 1364, needsLogin: true },
} as const;

export type FreeModel = keyof typeof FREE_MODELS;

export const isFreeModel = (v: unknown): v is FreeModel => typeof v === "string" && Object.hasOwn(FREE_MODELS, v);

export const FREE_PROMPT_MAX = 600;
/** Pictures a day: before signing in, and after. */
export const FREE_A_DAY = { visitor: 2, login: 10 } as const;
