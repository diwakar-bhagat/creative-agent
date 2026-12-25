import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useModalPhase } from "./Modal";

/**
 * Full-size view of one image. Radix handles focus, Esc and the outside click; the
 * transitions.dev modal (.t-modal) handles the motion: scale up on open, softer and
 * faster on close, and only then unmount.
 */
export function Lightbox({ src, alt, trigger }: { src: string; alt: string; trigger: ReactNode }) {
  const { panel, mounted, cls, setOpen } = useModalPhase();

  return (
    <Dialog.Root open={mounted} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={`t-modal fixed inset-0 z-40 bg-black/80 ${cls}`} style={{ transform: "none" }} />
        <Dialog.Content
          ref={panel}
          className={`t-modal fixed inset-0 z-50 flex items-center justify-center p-4 outline-none sm:p-10 ${cls}`}
        >
          <Dialog.Title className="sr-only">{alt}</Dialog.Title>
          <Dialog.Close asChild>
            <button type="button" className="press absolute top-3 right-3 min-h-11 rounded-full bg-black/50 px-4 text-[14px] text-white/85 hover:text-white">
              Close
            </button>
          </Dialog.Close>
          <img src={src} alt={alt} className="max-h-full max-w-full rounded-[14px] object-contain" />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
