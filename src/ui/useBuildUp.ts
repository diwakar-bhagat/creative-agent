import { useLayoutEffect, type RefObject } from "react";

export type BuildUpVariant = "generation" | "image";

/**
 * Plays a transitions.dev build-up on an element: "generation" draws the element's own
 * outline and parts in dots before the real UI fades in; "image" sketches, halftones and dots
 * an image before the photo itself. A moment, not a loading state. Reduced motion gets a plain
 * 200ms fade from the runtime itself. Any failure (no canvas, as in tests) just shows the
 * element. Returns a cancel function.
 */
export function playBuildUp(el: HTMLElement, variant: BuildUpVariant, onStart?: () => void): () => void {
  if (/jsdom/i.test(navigator.userAgent)) return () => {};
  let run: { cancel(): void } | undefined;
  let cancelled = false;
  el.style.opacity = "0"; // hold it hidden until the runtime takes over, so it never flashes in
  void (async () => {
    try {
      await document.fonts.ready;
      if (el instanceof HTMLImageElement) await el.decode().catch(() => {});
      const { generate } = await import("../vendor/ui-generation/ui-generation.js");
      if (cancelled) return; // React's dev double-run cancels the first pass; the second one plays
      onStart?.();
      el.style.opacity = "";
      run = generate(el, { variant });
    } catch {
      el.style.opacity = "";
    }
  })();
  return () => {
    cancelled = true;
    el.style.opacity = "";
    run?.cancel();
  };
}

/** What has played since the page loaded. A refresh empties it. */
const played = new Set<string>();

/**
 * Plays the build-up when `play` is true on mount. With `onceKey` it plays on every page load,
 * refreshes included, but not when you come back to the screen without one. Typing or clicking
 * in the element finishes it at once, so it never makes anyone wait.
 */
export function useBuildUp(
  ref: RefObject<HTMLElement | null>,
  play: boolean,
  { variant = "generation", onceKey }: { variant?: BuildUpVariant; onceKey?: string } = {},
) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!play || !el || (onceKey && played.has(onceKey))) return;
    const stop = playBuildUp(el, variant, () => onceKey && played.add(onceKey));
    const events = ["pointerdown", "keydown"] as const;
    for (const e of events) el.addEventListener(e, stop, { once: true });
    return () => {
      for (const e of events) el.removeEventListener(e, stop);
      stop();
    };
  }, [ref, play, variant, onceKey]);
}
