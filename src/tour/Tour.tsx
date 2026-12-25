import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../ui/Button";
import type { TourStep } from "./steps";

type Props = {
  steps: TourStep[];
  onClose: () => void;
  /** The last card's button. */
  finish: { label: string; onClick: () => void };
};

const PAD = 6;
const GAP = 12;
const EDGE = 12;

type Box = { top: number; left: number; width: number; height: number };

function findTarget(step: TourStep): HTMLElement | null {
  for (const sel of step.target ?? []) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/** Below the target, else above, else beside it, else over the bottom of the screen. */
function placeCard(t: Box, card: { width: number; height: number }): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.min(Math.max(EDGE, t.left), Math.max(EDGE, vw - card.width - EDGE));
  const below = t.top + t.height + GAP;
  if (below + card.height <= vh - EDGE) return { top: below, left };
  if (t.top - GAP - card.height >= EDGE) return { top: t.top - GAP - card.height, left };
  const beside = t.left + t.width + GAP;
  if (beside + card.width <= vw - EDGE) return { top: Math.min(Math.max(EDGE, t.top), vh - card.height - EDGE), left: beside };
  return { top: Math.max(EDGE, vh - card.height - EDGE), left };
}

/** Points at one real part of the screen at a time. The page behind is dimmed and can't be pressed. */
export function Tour({ steps, onClose, finish }: Props) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  const measure = useCallback(() => {
    const el = findTarget(step);
    if (!el || !card.current) {
      setBox(null);
      setPos(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const b = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
    setBox(b);
    setPos(placeCard(b, { width: card.current.offsetWidth, height: card.current.offsetHeight }));
  }, [step]);

  // Radix mounts the card in a portal, so the first measure waits a frame for it.
  useLayoutEffect(() => {
    findTarget(step)?.scrollIntoView?.({ block: "center" });
    measure();
    const id = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, step]);

  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={`fade-in fixed inset-0 z-50 ${box ? "" : "bg-black/50"}`} />
        {box && <div aria-hidden data-tour-spot className="tour-spot pointer-events-none fixed z-50 rounded-[14px]" style={box} />}
        <Dialog.Content
          ref={card}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            next.current?.focus();
          }}
          // A stray press outside must not end the tour; Skip and Escape do.
          onInteractOutside={(e) => e.preventDefault()}
          // Above the spotlight: Radix portals each part on its own, so DOM order doesn't settle it.
          style={pos ?? undefined}
          className={`tour-card fixed z-[60] flex max-h-[calc(100dvh-24px)] w-[min(340px,calc(100vw-24px))] flex-col gap-4 overflow-y-auto rounded-[14px] border border-rule bg-raised p-4 outline-none ${
            pos ? "" : "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          }`}
        >
          <div aria-live="polite" className="flex flex-col gap-1.5">
            <Dialog.Title className="pr-8 text-[16px] leading-snug font-medium">{step.title}</Dialog.Title>
            <Dialog.Description className="text-[14px] leading-6 text-muted">{step.text}</Dialog.Description>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="type-label">
              {i + 1} of {steps.length}
            </span>
            <span className="flex items-center gap-1">
              {i > 0 ? (
                <Button tone="plain" onClick={() => setI(i - 1)}>
                  Back
                </Button>
              ) : (
                <Button tone="plain" onClick={onClose}>
                  Skip tour
                </Button>
              )}
              <Button ref={next} tone="primary" onClick={() => (last ? finish.onClick() : setI(i + 1))}>
                {last ? finish.label : "Next"}
              </Button>
            </span>
          </div>
          {i > 0 && (
            <Dialog.Close asChild>
              <button type="button" aria-label="Close tour" className="press absolute top-1 right-1 inline-flex size-11 items-center justify-center rounded-full text-muted hover:text-fg sm:size-9">
                <svg aria-hidden width="12" height="12" viewBox="0 0 12 12">
                  <path d="m2 2 8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </button>
            </Dialog.Close>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
