/**
 * The brand kit: a name, a few rules and words to avoid, kept in this browser until login exists.
 * It is added as one line to Guided messages and Pollo prompts, never in Auto mode.
 */

import { useEffect, useState } from "react";

export type BrandKit = { name: string; rules: string[]; avoid: string[] };

const KEY = "ca_brand_v1";
const MAX_LINE = 300;
const MAX_RULES = 5;

const clean = (xs: unknown): string[] =>
  Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean) : [];

export function readBrand(): BrandKit | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const k = JSON.parse(raw) as Partial<BrandKit>;
    if (typeof k.name !== "string" || !Array.isArray(k.rules) || !Array.isArray(k.avoid)) return null;
    return { name: k.name, rules: clean(k.rules), avoid: clean(k.avoid) };
  } catch {
    return null;
  }
}

export function saveBrand(k: BrandKit | null): void {
  if (!k) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(k));
  window.dispatchEvent(new Event(BRAND_EVENT));
}

/** The brand kit, kept current when it is saved anywhere in this tab. */
export function useBrand(): BrandKit | null {
  const [k, setK] = useState(readBrand);
  useEffect(() => {
    const on = () => setK(readBrand());
    window.addEventListener(BRAND_EVENT, on);
    return () => window.removeEventListener(BRAND_EVENT, on);
  }, []);
  return k;
}

/** "Brand: Acme. Keep: white background. Avoid: neon." with empty parts left out, at most 300 characters. */
export function brandLine(k: BrandKit | null): string {
  if (!k) return "";
  const parts: string[] = [];
  const name = k.name.trim();
  const rules = clean(k.rules).slice(0, MAX_RULES);
  const avoid = clean(k.avoid);
  if (name) parts.push(`Brand: ${name}.`);
  if (rules.length) parts.push(`Keep: ${rules.join(", ")}.`);
  if (avoid.length) parts.push(`Avoid: ${avoid.join(", ")}.`);
  return parts.join(" ").slice(0, MAX_LINE);
}

/** The text with the brand line after a blank line, the text cut so the whole fits `max`. */
export function withBrand(text: string, line: string, max: number): string {
  if (!line) return text;
  const tail = `\n\n${line}`;
  return text.slice(0, Math.max(0, max - tail.length)) + tail;
}

/** Must match MAX_TEXT in api/_routes/chats/[id]/messages.ts. */
const MAX_MESSAGE = 4000;

/** A message as sent: with the brand line in Guided mode only. */
export function forMessage(text: string, guided: boolean, k: BrandKit | null): string {
  return guided ? withBrand(text, brandLine(k), MAX_MESSAGE) : text;
}

/** Tells open views (the rail, the chat) that the brand kit changed. */
export const BRAND_EVENT = "ca-brand";
