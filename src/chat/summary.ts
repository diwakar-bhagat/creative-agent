import type { ThreadItem } from "../shared/types";

/** What a chat made, for its row in the history rail: "2 images · 1 video". */
export function summarize(all: ThreadItem[]): string | undefined {
  // Where a take was kept, the other takes of its step don't count as made.
  const kept = new Set(all.flatMap((i) => (i.kind === "image" || i.kind === "video") && i.take?.kept ? [i.take.group] : []));
  const items = all.filter((i) => !((i.kind === "image" || i.kind === "video") && i.take && kept.has(i.take.group) && !i.take.kept));
  const count = (kind: "image" | "video") => items.filter((i) => i.kind === kind).length;
  const parts = (["image", "video"] as const)
    .map((k) => [k, count(k)] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : undefined;
}
