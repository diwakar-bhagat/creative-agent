import { Link } from "react-router-dom";
import type { NoticeAction, ThreadItem } from "../shared/types";
import { Button } from "../ui/Button";

type Item = Extract<ThreadItem, { kind: "notice" }>;

const LABEL: Record<NoticeAction, string> = { retry: "Try again", demo: "See the demo chat", "new-chat": "New chat" };

/** What happened, and the one next step. */
export function ErrorNotice({ item, onAction }: { item: Item; onAction: (a: NoticeAction) => void }) {
  return (
    <div
      data-kind="notice"
      role={item.tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] ${item.tone === "error" ? "text-fg" : "text-muted"}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${item.tone === "error" ? "bg-accent" : "bg-muted"}`} aria-hidden />
      <p className="min-w-0 flex-1">{item.text}</p>
      {item.action === "demo" ? (
        <Link to="/demo" className="inline-flex min-h-11 items-center text-[14px] underline underline-offset-2 sm:min-h-9">
          {LABEL.demo}
        </Link>
      ) : item.action ? (
        <Button onClick={() => onAction(item.action!)}>{LABEL[item.action]}</Button>
      ) : null}
    </div>
  );
}
