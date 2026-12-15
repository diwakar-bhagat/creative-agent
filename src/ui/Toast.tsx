import { useEffect, useRef, useState } from "react";

/**
 * One short status line at the top (transitions.dev toast: rises in with a cross-blur,
 * leaves a little faster). Pass null to dismiss; it stays mounted until the exit finishes.
 */
export function Toast({ text }: { text: string | null }) {
  const [shownText, setShownText] = useState(text);
  const [open, setOpen] = useState(false);
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (text) {
      setShownText(text);
      const id = requestAnimationFrame(() => setOpen(true));
      return () => cancelAnimationFrame(id);
    }
    setOpen(false);
    const ms = el.current ? parseFloat(getComputedStyle(el.current).getPropertyValue("--toast-close")) || 250 : 250;
    const t = setTimeout(() => setShownText(null), ms);
    return () => clearTimeout(t);
  }, [text]);

  if (!shownText) return null;
  return (
    <div
      ref={el}
      role="status"
      className={`t-toast absolute top-14 left-1/2 z-30 -ml-[min(45vw,180px)] w-[min(90vw,360px)] rounded-full border border-rule bg-raised px-4 py-2 text-center text-[14px] shadow-[0_8px_24px_rgb(0_0_0/0.12)] md:top-4 ${open ? "is-open" : ""}`}
    >
      {shownText}
    </div>
  );
}
