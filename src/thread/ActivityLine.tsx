import { useState } from "react";
import { ThinkingOrb } from "thinking-orbs";
import type { ThreadItem } from "../shared/types";

type Item = Extract<ThreadItem, { kind: "activity" }>;

export function ActivityLine({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const secs = item.durationMs ? ` · ${Math.max(1, Math.round(item.durationMs / 1000))}s` : "";
  return (
    <div data-kind="activity" className="font-mono text-[13px] text-muted">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="-mx-1 inline-flex min-h-11 items-center gap-2 rounded-[6px] px-1 hover:text-fg sm:min-h-7"
      >
        {item.status === "running" ? (
          <>
            <span aria-hidden className="-my-1 inline-flex size-5 items-center justify-center">
              <ThinkingOrb state="working" size={20} />
            </span>
            <span className="t-shimmer" data-text={item.label}>
              {item.label}
            </span>
          </>
        ) : (
          <>
            <Caret open={open} />
            <span>{`${item.label}${secs}`}</span>
          </>
        )}
      </button>
      {open && (
        <ol className="mt-1 flex flex-col gap-0.5 border-l border-rule pl-3">
          {item.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Caret({ open }: { open: boolean }) {
  return (
    <svg aria-hidden width="8" height="8" viewBox="0 0 8 8" className={`transition-transform duration-150 ${open ? "rotate-90" : ""}`}>
      <path d="M2 1l4 3-4 3" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
