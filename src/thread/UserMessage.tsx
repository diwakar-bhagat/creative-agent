import type { ThreadItem } from "../shared/types";

type Item = Extract<ThreadItem, { kind: "user" }>;

export function UserMessage({ item }: { item: Item }) {
  return (
    <div data-kind="user" className="flex flex-col items-end gap-2">
      {item.attachments.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2">
          {item.attachments.map((a, i) =>
            a.url && (a.mimeType ?? "").startsWith("image/") ? (
              <img key={i} src={a.url} alt="" className="size-16 rounded-[8px] border border-rule object-cover" />
            ) : (
              <span key={i} className="rounded-[8px] border border-rule px-2 py-1 type-label">
                {a.kind === "artifact" ? "Earlier result" : (a.name ?? (a.kind === "image" ? "Image" : "Video"))}
              </span>
            ),
          )}
        </div>
      )}
      {item.text && (
        <p className="max-w-[85%] rounded-[14px] bg-surface px-3.5 py-2 break-words whitespace-pre-wrap">{item.text}</p>
      )}
    </div>
  );
}
