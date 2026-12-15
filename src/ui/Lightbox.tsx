import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

/** Full-size view of one image. Esc or a click outside closes it. */
export function Lightbox({ src, alt, trigger }: { src: string; alt: string; trigger: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-40 bg-black/80" />
        <Dialog.Content className="pop-in fixed inset-0 z-50 flex items-center justify-center p-4 outline-none sm:p-10">
          <Dialog.Title className="sr-only">{alt}</Dialog.Title>
          <Dialog.Close asChild>
            <button type="button" className="absolute top-3 right-3 min-h-11 rounded-[8px] px-3 text-[14px] text-white/80 hover:text-white">
              Close
            </button>
          </Dialog.Close>
          <img src={src} alt={alt} className="max-h-full max-w-full rounded-[10px] object-contain" />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
