import { LayoutGroup } from "framer-motion";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AttachmentRef, NoticeAction, ThreadItem } from "../shared/types";
import { ActivityLine } from "./ActivityLine";
import { AssistantText } from "./AssistantText";
import { ErrorNotice } from "./ErrorNotice";
import { MediaResult } from "./MediaResult";
import { OperationCard } from "./OperationCard";
import { PlanCard } from "./PlanCard";
import { TakesRow } from "./TakesRow";
import { UserMessage } from "./UserMessage";

type InputItem = Extract<ThreadItem, { kind: "question" | "approval" | "shot" }>;

type Props = {
  items: ThreadItem[];
  onUseInNext: (ref: AttachmentRef) => void;
  onAction: (a: NoticeAction) => void;
  renderInput?: (item: InputItem) => ReactNode;
  footer?: ReactNode;
  /** Follow new items to the bottom (a live chat). The read-only demo starts at the top. */
  follow?: boolean;
  /** The agent is running: results that arrive now get the build-up. Loaded ones never do. */
  live?: boolean;
  /** Keep one Pollo take (by task id). */
  onKeep?: (taskId: string) => void;
  /** Make a Pollo image again at another aspect. */
  onNewAspect?: (taskId: string, aspect: string) => void;
};

type Take = Extract<ThreadItem, { kind: "image" | "video" | "operation" | "notice" }>;
type Row = { key: string; item: ThreadItem } | { key: string; takes: Take[] };

const takeOf = (i: ThreadItem) => ("take" in i && i.take ? i.take : undefined);

/** Adjacent takes of one step become one row. */
function rows(items: ThreadItem[]): Row[] {
  const out: Row[] = [];
  for (const item of items) {
    const t = takeOf(item);
    const last = out[out.length - 1];
    if (t && last && "takes" in last && takeOf(last.takes[0])?.group === t.group) last.takes.push(item as Take);
    // Keyed by the group, not the first take: its id changes when it finishes, and a new key
    // would remount the row and replay its siblings' build-up.
    else if (t) out.push({ key: `takes:${t.group}`, takes: [item as Take] });
    else out.push({ key: item.id, item });
  }
  return out;
}

const STICK_PX = 80;

/** The conversation. Sticks to the bottom as it grows, unless the person has scrolled up to read. */
export function Thread({ items, onUseInNext, onAction, renderInput, footer, follow = true, live = false, onKeep, onNewAspect }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  // Ids on screen at first render (loaded from history or the demo) never build up.
  const [initial] = useState(() => new Set(items.map((i) => i.id)));
  // Each new media item decides once, on its first render, whether it arrived during a run.
  const fresh = useRef(new Map<string, boolean>());
  const stuck = useRef(follow);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  }, [items]);

  return (
    <div
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <LayoutGroup>
        <ol className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-4 py-6 sm:px-6">
          {rows(items).map((row) =>
            "takes" in row ? (
              <li key={row.key}>
                <TakesRow items={row.takes} render={(i) => render(i, true)} onKeep={onKeep} />
              </li>
            ) : (
              <li key={row.key} className={row.item.kind === "user" ? "pt-3 first:pt-0" : ""}>
                {render(row.item)}
              </li>
            ),
          )}
        </ol>
      </LayoutGroup>
      {footer}
    </div>
  );

  function render(item: ThreadItem, compact = false): ReactNode {
    switch (item.kind) {
      case "user":
        return <UserMessage item={item} />;
      case "text":
        return <AssistantText text={item.text} />;
      case "activity":
        return <ActivityLine item={item} />;
      case "plan":
        return <PlanCard item={item} />;
      case "operation":
        return <OperationCard item={item} />;
      case "image":
      case "video":
        if (!fresh.current.has(item.id)) fresh.current.set(item.id, live && !initial.has(item.id));
        return (
          <MediaResult
            item={item}
            onUseInNext={onUseInNext}
            buildUp={fresh.current.get(item.id)}
            compact={compact}
            onNewAspect={onNewAspect && item.source === "pollo" ? (a) => onNewAspect(item.id.replace(/^pollo:/, ""), a) : undefined}
          />
        );
      case "question":
      case "approval":
      case "shot":
        return renderInput?.(item) ?? null;
      case "notice":
        return <ErrorNotice item={item} onAction={onAction} />;
    }
  }
}
