import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { COPY, type AttachmentRef, type ThreadItem } from "../shared/types";
import { Button } from "../ui/Button";
import { Lightbox } from "../ui/Lightbox";
import { playBuildUp } from "../ui/useBuildUp";
import { MORPH } from "./motion";

type Item = Extract<ThreadItem, { kind: "image" | "video" }>;

/**
 * An image or video result. A pulsing placeholder holds the space while the file loads,
 * then cross-fades and cross-blurs into it (transitions.dev skeleton reveal). It never
 * shows a broken icon: a file that fails to load says so. An image that arrives during a live run
 * (`buildUp`) is made in front of you: sketch, halftone, dots, then the photo.
 */
/** Aspects a Pollo image can be remade at (both Pollo image models take all four). */
const NEW_ASPECTS = ["1:1", "3:4", "9:16", "16:9"];

export function MediaResult({
  item,
  onUseInNext,
  buildUp = false,
  onNewAspect,
  compact = false,
}: {
  item: Item;
  onUseInNext: (ref: AttachmentRef) => void;
  buildUp?: boolean;
  onNewAspect?: (aspect: string) => void;
  /** In a takes row: short button words (full names for screen readers), no label. */
  compact?: boolean;
}) {
  const [aspects, setAspects] = useState(false);
  const remake = item.kind === "image" && item.source === "pollo" && onNewAspect ? onNewAspect : undefined;
  const played = useRef(false);
  const stopBuildUp = useRef<() => void>(undefined);
  useEffect(() => () => stopBuildUp.current?.(), []);
  const [expired, setExpired] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const label = item.kind === "image" ? "Generated image" : "Generated video";
  const shown = ratio ?? (item.kind === "image" ? 1 : 16 / 9);

  return (
    <motion.figure
      data-kind={item.kind}
      data-build-up={buildUp || undefined}
      layoutId={item.layoutId}
      transition={MORPH}
      className="flex w-full flex-col overflow-hidden rounded-[14px] border border-rule bg-surface"
      // The frame is as wide as the picture: never wider than 640px, never taller than 70% of the
      // window, and never so narrow that its actions are cut off (a tall picture then sits centred).
      style={{ maxWidth: expired ? 640 : `min(640px, calc(70vh * ${shown}))`, minWidth: "min(100%, 280px)" }}
    >
      {expired ? (
        <p className="px-4 py-6 text-[14px] text-muted">{COPY.expired}</p>
      ) : (
        <div
          className={`t-skel w-full ${ratio ? "is-revealed" : ""}`}
          style={{ aspectRatio: String(shown), maxHeight: "70vh" }}
        >
          <div className="t-skel-skeleton is-pulsing" aria-hidden>
            <div className="size-full bg-rule/60" />
          </div>
          <div className="t-skel-content">
            {item.kind === "image" ? (
              <Lightbox
                src={item.url}
                alt={label}
                trigger={
                  <button type="button" className="block size-full cursor-zoom-in" aria-label="Open full size">
                    <img
                      src={item.url}
                      alt={label}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setRatio(img.naturalWidth / img.naturalHeight || 1);
                        if (buildUp && !played.current) {
                          played.current = true;
                          stopBuildUp.current = playBuildUp(img, "image");
                        }
                      }}
                      onError={() => setExpired(true)}
                      className="block size-full object-contain"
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
                onLoadedMetadata={(e) => setRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight || 16 / 9)}
                onError={() => setExpired(true)}
                className="block size-full bg-black object-contain"
              />
            )}
          </div>
        </div>
      )}
      {!expired && (
        <figcaption className="flex flex-wrap items-center gap-1 border-t border-rule px-2 py-1.5">
          {item.label && !compact && <span className="type-label min-w-0 truncate px-2">{item.label}</span>}
          <a
            href={item.url}
            download
            aria-label={compact ? "Download" : undefined}
            target="_blank"
            rel="noreferrer noopener"
            className={`press inline-flex min-h-11 items-center rounded-full text-[14px] text-muted hover:text-fg sm:min-h-9 ${compact ? "px-2" : "px-3"}`}
          >
            {compact ? "Save" : "Download"}
          </a>
          <Button
            tone="plain"
            aria-label={compact ? "Use in next message" : undefined}
            className={compact ? "px-2" : ""}
            onClick={() =>
              onUseInNext(
                item.source === "pollo"
                  ? { kind: item.mimeType.startsWith("image/") ? "image" : "file", url: item.url, mimeType: item.mimeType, name: item.label }
                  : { kind: "artifact", artifactId: item.artifactId, url: item.url, mimeType: item.mimeType },
              )
            }
          >
            {compact ? "Use" : "Use in next message"}
          </Button>
          {remake && (
            <Button
              tone="plain"
              aria-label={compact ? "New aspect" : undefined}
              className={compact ? "px-2" : ""}
              aria-expanded={aspects}
              onClick={() => setAspects((v) => !v)}
            >
              {compact ? "Aspect" : "New aspect"}
            </Button>
          )}
          {remake && aspects && (
            <span role="group" aria-label="Make it again at" className="flex w-full flex-wrap gap-1 px-1 pb-1">
              {NEW_ASPECTS.filter((a) => a !== item.aspect).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setAspects(false);
                    remake(a);
                  }}
                  className="press min-h-11 rounded-full border border-rule px-3 font-mono text-[13px] tabular-nums text-muted hover:text-fg sm:min-h-8"
                >
                  {a}
                </button>
              ))}
            </span>
          )}
        </figcaption>
      )}
    </motion.figure>
  );
}
