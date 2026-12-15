import { useLayoutEffect, type RefObject } from "react";

const KEY = "built-up";

/**
 * Plays the transitions.dev "generation" build-up on an element: a dot field, the element's
 * own outline and parts traced in dots, then the real UI fading in. A moment, not a loading
 * state, so it plays once per visit (per browser tab). Reduced motion gets a plain 200ms fade
 * from the runtime itself. Any failure (no canvas, as in tests) just shows the element.
 */
export function useBuildUp(ref: RefObject<HTMLElement | null>, play: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!play || !el || sessionStorage.getItem(KEY)) return;
    if (/jsdom/i.test(navigator.userAgent)) return;
    let run: { cancel(): void } | undefined;
    let cancelled = false;
    el.style.opacity = "0"; // hold it hidden until the runtime takes over, so it never flashes in
    void (async () => {
      try {
        await document.fonts.ready;
        const { generate } = await import("../vendor/ui-generation/ui-generation.js");
        if (cancelled) return; // React's dev double-run cancels the first pass; the second one plays
        sessionStorage.setItem(KEY, "1");
        el.style.opacity = "";
        run = generate(el, { variant: "generation" });
      } catch {
        el.style.opacity = "";
      }
    })();
    return () => {
      cancelled = true;
      el.style.opacity = "";
      run?.cancel();
    };
  }, [ref, play]);
}
