import type { ReactNode } from "react";
import type { ThreadItem } from "../shared/types";

type Take = Extract<ThreadItem, { kind: "image" | "video" | "operation" | "notice" }>;

/** Takes of one Pollo step, side by side. Keeping one dims the others; nothing is deleted. */
export function TakesRow({ items, render, onKeep }: { items: Take[]; render: (item: Take) => ReactNode; onKeep?: (taskId: string) => void }) {
  const anyKept = items.some((i) => i.take?.kept);
  return (
    <div data-kind="takes" className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-3">
      {items.map((item) => {
        const t = item.take!;
        const made = item.kind === "image" || item.kind === "video";
        return (
          <div
            key={item.id}
            data-dimmed={anyKept && !t.kept ? "" : undefined}
            className="flex min-w-0 flex-col gap-1.5 transition-opacity duration-150 ease-out data-[dimmed]:opacity-50"
          >
            {render(item)}
            <p className="mt-auto flex min-h-9 items-center justify-between gap-2 px-1">
              <span className="type-label tabular-nums">
                Take {t.index + 1} of {t.of}
              </span>
              {made && onKeep &&
                (t.kept ? (
                  <span className="type-label">Kept</span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Keep take ${t.index + 1}`}
                    onClick={() => onKeep(t.taskId)}
                    className="press min-h-11 rounded-full px-3 text-[14px] text-muted hover:text-fg sm:min-h-8"
                  >
                    Keep
                  </button>
                ))}
            </p>
          </div>
        );
      })}
    </div>
  );
}
