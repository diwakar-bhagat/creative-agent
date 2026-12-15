import type { ThreadItem } from "../shared/types";

/** What a chat made, for its row in the history rail: "2 images · 1 video". */
export function summarize(items: ThreadItem[]): string | undefined {
  const count = (kind: "image" | "video") => items.filter((i) => i.kind === kind).length;
  const parts = (["image", "video"] as const)
    .map((k) => [k, count(k)] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${k}${n === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : undefined;
}
