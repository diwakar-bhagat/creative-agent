import { LayoutGroup } from "framer-motion";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { AttachmentRef, NoticeAction, ThreadItem } from "../shared/types";
import { ActivityLine } from "./ActivityLine";
import { AssistantText } from "./AssistantText";
import { ErrorNotice } from "./ErrorNotice";
import { MediaResult } from "./MediaResult";
import { OperationCard } from "./OperationCard";
import { PlanCard } from "./PlanCard";
import { UserMessage } from "./UserMessage";

type InputItem = Extract<ThreadItem, { kind: "question" | "approval" }>;

type Props = {
  items: ThreadItem[];
  onUseInNext: (ref: AttachmentRef) => void;
  onAction: (a: NoticeAction) => void;
  renderInput?: (item: InputItem) => ReactNode;
  footer?: ReactNode;
  /** Follow new items to the bottom (a live chat). The read-only demo starts at the top. */
  follow?: boolean;
};

const STICK_PX = 80;

/** The conversation. Sticks to the bottom as it grows, unless the person has scrolled up to read. */
export function Thread({ items, onUseInNext, onAction, renderInput, footer, follow = true }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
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
          {items.map((item) => (
            <li key={item.id} className={item.kind === "user" ? "pt-3 first:pt-0" : ""}>
              {render(item)}
            </li>
          ))}
        </ol>
      </LayoutGroup>
      {footer}
    </div>
  );

  function render(item: ThreadItem): ReactNode {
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
        return <MediaResult item={item} onUseInNext={onUseInNext} />;
      case "question":
      case "approval":
        return renderInput?.(item) ?? null;
      case "notice":
        return <ErrorNotice item={item} onAction={onAction} />;
    }
  }
}
