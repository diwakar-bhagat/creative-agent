export type Pending = {
  key: string;
  name: string;
  /** For the thumbnail: an object URL for files, the URL itself for links and results. */
  preview?: string;
  isImage: boolean;
  status: "uploading" | "done" | "error";
  pct: number;
  error?: string;
};

export function AttachmentChip({ a, onRemove }: { a: Pending; onRemove: () => void }) {
  return (
    <li className="fade-in flex max-w-full items-center gap-2 rounded-[14px] border border-rule bg-surface py-1 pr-1 pl-1">
      <span className="relative size-9 shrink-0 overflow-hidden rounded-[6px] bg-surface">
        {a.isImage && a.preview ? (
          <img src={a.preview} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center font-mono text-[10px] text-muted">{a.isImage ? "IMG" : "VID"}</span>
        )}
        {a.status === "uploading" && (
          <span className="absolute inset-x-0 bottom-0 h-[3px] bg-rule">
            <span className="block h-full origin-left bg-fg transition-transform duration-200" style={{ transform: `scaleX(${a.pct / 100})` }} />
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13px]">{a.name}</span>
        {a.status === "error" ? (
          <span className="text-[12px] text-danger">{a.error}</span>
        ) : a.status === "uploading" ? (
          <span className="font-mono text-[12px] text-muted tabular-nums">{a.pct}%</span>
        ) : null}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${a.name}`}
        className="press ml-1 flex size-11 shrink-0 items-center justify-center rounded-[6px] text-muted hover:text-fg sm:size-7"
      >
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10">
          <path d="M1.5 1.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
    </li>
  );
}
