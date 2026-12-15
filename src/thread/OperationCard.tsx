import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { ThreadItem } from "../shared/types";
import { Progress } from "../ui/Progress";
import { MORPH } from "./motion";

type Item = Extract<ThreadItem, { kind: "operation" }>;

/** A running task: kind, model, elapsed time and progress. Morphs into its result card. */
export function OperationCard({ item }: { item: Item }) {
  const started = useRef(Date.now());
  const running = item.status === "queued" || item.status === "in_progress";
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const pct = item.progress?.total ? Math.round((item.progress.completed / item.progress.total) * 100) : undefined;
  const meta = [item.name, item.model, clock(now - started.current)].filter(Boolean).join(" · ");
  const failed = item.status === "failed";

  return (
    <motion.section
      data-kind="operation"
      layoutId={item.id}
      transition={MORPH}
      className="flex max-w-[640px] flex-col gap-2.5 rounded-[10px] border border-rule px-4 py-3"
    >
      <div className="flex items-baseline justify-between gap-3 font-mono text-[13px] text-muted">
        <span className="truncate">{meta}</span>
        {pct !== undefined && running && <span className="tabular-nums">{pct}%</span>}
      </div>
      {running && <Progress value={pct} label={`${item.name} progress`} />}
      {item.progress?.message && running && <p className="text-[14px] text-muted">{item.progress.message}</p>}
      {failed && <p className="text-[14px] text-fg">{item.error ?? "This task failed."}</p>}
      {item.status === "cancelled" && <p className="text-[14px] text-muted">Stopped.</p>}
    </motion.section>
  );
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
