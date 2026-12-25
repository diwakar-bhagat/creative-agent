import { Button } from "../ui/Button";

/** The picture made before signing in, waiting on the empty screen until it is used or closed. */
export function KeptPicture({ prompt, image, onUse, onClose }: { prompt: string; image: string; onUse: () => void; onClose: () => void }) {
  const type = image.slice(5, image.indexOf(";"));
  return (
    <section aria-label="Your picture" className="fade-in mx-auto flex w-full max-w-[560px] flex-col items-center gap-4">
      <img src={image} alt={prompt} className="max-h-[34vh] w-auto max-w-full rounded-[14px] border border-rule" />
      <h1 className="type-title text-center">Your picture is here</h1>
      <div className="flex flex-wrap justify-center gap-2">
        <Button tone="primary" onClick={onUse}>
          Use it in a message
        </Button>
        <a
          href={image}
          download={`picture.${type.split("/")[1] ?? "jpg"}`}
          className="press inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-[14px] font-medium hover:bg-rule sm:min-h-9"
        >
          Save picture
        </a>
        <Button tone="plain" onClick={onClose}>
          Close
        </Button>
      </div>
    </section>
  );
}
