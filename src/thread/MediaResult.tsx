import { motion } from "framer-motion";
import { useState } from "react";
import { COPY, type AttachmentRef, type ThreadItem } from "../shared/types";
import { Button } from "../ui/Button";
import { Lightbox } from "../ui/Lightbox";
import { MORPH } from "./motion";

type Item = Extract<ThreadItem, { kind: "image" | "video" }>;

/** An image or video result. It develops from a blur once loaded, and never shows a broken icon. */
export function MediaResult({ item, onUseInNext }: { item: Item; onUseInNext: (ref: AttachmentRef) => void }) {
  const [expired, setExpired] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const label = item.kind === "image" ? "Generated image" : "Generated video";

  return (
    <motion.figure
      data-kind={item.kind}
      layoutId={item.layoutId}
      transition={MORPH}
      className="flex max-w-[640px] flex-col overflow-hidden rounded-[10px] border border-rule"
    >
      {expired ? (
        <p className="px-4 py-6 text-[14px] text-muted">{COPY.expired}</p>
      ) : item.kind === "image" ? (
        <Lightbox
          src={item.url}
          alt={label}
          trigger={
            <button type="button" className="block cursor-zoom-in bg-surface" aria-label="Open full size">
              <img
                src={item.url}
                alt={label}
                data-loaded={loaded}
                onLoad={() => setLoaded(true)}
                onError={() => setExpired(true)}
                className="develop block max-h-[70vh] w-full object-contain"
              />
            </button>
          }
        />
      ) : (
        <video
          src={item.url}
          controls
          playsInline
          preload="metadata"
          aria-label={label}
          data-loaded={loaded}
          onLoadedData={() => setLoaded(true)}
          onLoadedMetadata={() => setLoaded(true)}
          onError={() => setExpired(true)}
          className="develop block max-h-[70vh] w-full bg-black"
        />
      )}
      {!expired && (
        <figcaption className="flex flex-wrap items-center gap-1 border-t border-rule px-2 py-1.5">
          <a
            href={item.url}
            download
            target="_blank"
            rel="noreferrer noopener"
            className="press inline-flex min-h-11 items-center rounded-[8px] px-3 text-[14px] text-muted hover:text-fg sm:min-h-9"
          >
            Download
          </a>
          <Button
            tone="plain"
            onClick={() => onUseInNext({ kind: "artifact", artifactId: item.artifactId, url: item.url, mimeType: item.mimeType })}
          >
            Use in next message
          </Button>
        </figcaption>
      )}
    </motion.figure>
  );
}
