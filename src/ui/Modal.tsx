import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Phase = "closed" | "opening" | "open" | "closing";

/** The transitions.dev modal timing: scale up on open, faster on close, and only then unmount. */
export function useModalPhase() {
  const [phase, setPhase] = useState<Phase>("closed");
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== "opening") return;
    const id = requestAnimationFrame(() => setPhase("open"));
    return () => cancelAnimationFrame(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== "closing") return;
    const el = panel.current;
    const ms = el ? parseFloat(getComputedStyle(el).getPropertyValue("--modal-close-dur")) || 150 : 150;
    const t = setTimeout(() => setPhase("closed"), ms);
    return () => clearTimeout(t);
  }, [phase]);

  return {
    panel,
    mounted: phase !== "closed",
    cls: phase === "open" ? "is-open" : phase === "closing" ? "is-closing" : "",
    setOpen: (o: boolean) => setPhase((p) => (o ? (p === "open" ? p : "opening") : p === "closed" ? p : "closing")),
  };
}

type Props = { open: boolean; onClose: () => void; title: string; className?: string; children: ReactNode };

/** A dialog the page opens itself. Radix handles focus, Esc and screen readers. Scrolls when the screen is short. */
export function Modal({ open, onClose, title, className = "", children }: Props) {
  const { panel, mounted, cls, setOpen } = useModalPhase();
  useEffect(() => setOpen(open), [open]); // oxlint-disable-line react-hooks/exhaustive-deps -- setOpen only wraps a state setter
  return (
    <Dialog.Root open={mounted} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={`t-modal fixed inset-0 z-40 bg-black/70 ${cls}`} style={{ transform: "none" }} />
        <Dialog.Content
          ref={panel}
          aria-describedby={undefined}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          className={`t-modal fixed inset-0 z-50 flex overflow-y-auto p-4 outline-none ${cls} ${className}`}
        >
          <div className="m-auto w-full max-w-[400px] overflow-hidden rounded-[20px] bg-raised text-fg shadow-[0_24px_80px_rgb(0_0_0/0.5)]">
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
