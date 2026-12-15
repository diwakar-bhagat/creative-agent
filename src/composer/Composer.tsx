import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { COPY, type AttachmentRef } from "../shared/types";
import { overLimit, uploadKind } from "../shared/limits";
import { UploadError, uploadFile } from "../chat/upload";
import type { ChatStatus } from "../chat/useChat";
import { AttachmentChip, type Pending } from "./AttachmentChip";

export type ComposerHandle = {
  addArtifact(ref: AttachmentRef): void;
  fill(text: string): void;
  openPicker(): void;
};

type Props = {
  status: ChatStatus;
  onSend: (text: string, attachments: AttachmentRef[]) => void;
  onStop: () => void;
  /** Resolves the chat an upload belongs to, creating it on a new chat. */
  uploadContext: () => Promise<{ chat: string; token: string }>;
  upload?: typeof uploadFile;
};

type Entry = Pending & { ref?: AttachmentRef; abort?: AbortController };

const MAX_LINES = 8;
const MAX_ATTACHMENTS = 4;
const MEDIA_URL = /^https?:\/\/\S+\.(png|jpe?g|webp|gif|avif|mp4|mov|webm)(\?\S*)?$/i;
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

let n = 0;
function objectUrl(file: File): string | undefined {
  try {
    return URL.createObjectURL(file);
  } catch {
    return undefined; // the chip falls back to a label
  }
}
const key = () => `a${++n}`;

/** Text, attachments and the Send ↔ Stop button. */
export const Composer = forwardRef<ComposerHandle, Props>(function Composer({ status, onSend, onStop, uploadContext, upload = uploadFile }, ref) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<Entry[]>([]);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const patch = (k: string, p: Partial<Entry>) => setItems((xs) => xs.map((x) => (x.key === k ? { ...x, ...p } : x)));

  const addFiles = useCallback(
    async (files: File[]) => {
      for (const file of files.slice(0, MAX_ATTACHMENTS)) {
        const k = key();
        const kind = uploadKind(file.type);
        const isImage = kind === "image";
        const base: Entry = { key: k, name: file.name, isImage, status: "uploading", pct: 0 };
        if (!kind) {
          setItems((xs) => [...xs, { ...base, status: "error", error: "Images and videos only" }]);
          continue;
        }
        const limit = overLimit(file.type, file.size);
        if (limit) {
          setItems((xs) => [...xs, { ...base, status: "error", error: new UploadError("too-large", limit).message }]);
          continue;
        }
        const abort = new AbortController();
        const preview = isImage ? objectUrl(file) : undefined;
        setItems((xs) => [...xs, { ...base, preview, abort }]);
        try {
          const ctx = await uploadContext();
          const r = await upload(file, ctx, (pct) => patch(k, { pct }), abort.signal);
          patch(k, { status: "done", pct: 100, ref: r });
        } catch (e) {
          if (abort.signal.aborted) return;
          patch(k, { status: "error", error: e instanceof UploadError ? e.message : "Upload failed. Try again." });
        }
      }
    },
    [upload, uploadContext],
  );

  useImperativeHandle(ref, () => ({
    addArtifact(r) {
      const name = r.kind === "artifact" ? "Earlier result" : (r.name ?? "Attachment");
      const isImage = (r.mimeType ?? "").startsWith("image/");
      setItems((xs) => (xs.some((x) => x.ref?.kind === "artifact" && r.kind === "artifact" && x.ref.artifactId === r.artifactId) ? xs : [...xs, { key: key(), name, preview: r.url, isImage, status: "done", pct: 100, ref: r }]));
      box.current?.focus();
    },
    fill(t) {
      setText(t);
      requestAnimationFrame(() => {
        box.current?.focus();
        box.current?.setSelectionRange(t.length, t.length);
      });
    },
    openPicker() {
      picker.current?.click();
    },
  }));

  // Grow with the text, up to 8 lines, then scroll.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 24;
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_LINES + 16)}px`;
  }, [text]);

  useEffect(() => () => items.forEach((x) => x.preview?.startsWith("blob:") && URL.revokeObjectURL(x.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const running = status === "running";
  const uploading = items.some((x) => x.status === "uploading");
  const ready = items.filter((x) => x.status === "done" && x.ref);
  const canSend = !running && !uploading && (text.trim().length > 0 || ready.length > 0);

  function send() {
    if (!canSend) return;
    onSend(text.trim(), ready.map((x) => x.ref!));
    setText("");
    setItems([]);
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(e.clipboardData.files ?? []);
    if (files.length) {
      e.preventDefault();
      void addFiles(files);
      return;
    }
    const pasted = e.clipboardData.getData("text").trim();
    const m = pasted.match(MEDIA_URL);
    if (m) {
      e.preventDefault();
      const mimeType = MIME[m[1].toLowerCase()];
      const name = decodeURIComponent(new URL(pasted).pathname.split("/").pop() || pasted);
      const r: AttachmentRef = { kind: mimeType.startsWith("image/") ? "image" : "file", url: pasted, mimeType, name };
      setItems((xs) => [...xs, { key: key(), name, preview: pasted, isImage: mimeType.startsWith("image/"), status: "done", pct: 100, ref: r }]);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void addFiles(Array.from(e.dataTransfer.files));
      }}
      className={`flex flex-col gap-2 rounded-[12px] border bg-bg p-2 transition-colors duration-150 ${dragging ? "border-accent" : "border-rule focus-within:border-muted"}`}
    >
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-1 pt-1">
          {items.map((a) => (
            <AttachmentChip
              key={a.key}
              a={a}
              onRemove={() => {
                a.abort?.abort();
                setItems((xs) => xs.filter((x) => x.key !== a.key));
              }}
            />
          ))}
        </ul>
      )}
      <label className="sr-only" htmlFor="composer">
        Message
      </label>
      <textarea
        id="composer"
        ref={box}
        rows={1}
        value={text}
        maxLength={4000}
        placeholder={COPY.placeholder}
        onChange={(e) => setText(e.target.value)}
        onPaste={onPaste}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        className="max-h-[60vh] w-full resize-none bg-transparent px-2 py-1.5 text-[16px] leading-6 outline-none placeholder:text-muted sm:text-[15px]"
      />
      <div className="flex items-center justify-between gap-2">
        <input
          ref={picker}
          type="file"
          accept="image/*,video/*"
          multiple
          aria-label="Attach an image or video"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            void addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => picker.current?.click()}
          className="press inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-2.5 text-[14px] text-muted hover:text-fg sm:min-h-9"
        >
          <svg aria-hidden width="14" height="14" viewBox="0 0 14 14">
            <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.4" />
          </svg>
          Attach
        </button>
        {running ? (
          <button type="button" onClick={onStop} className="press inline-flex min-h-11 items-center rounded-[8px] border border-rule px-4 text-[14px] font-medium hover:bg-surface sm:min-h-9">
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!canSend} className="press inline-flex min-h-11 items-center rounded-[8px] bg-accent px-4 text-[14px] font-medium text-white disabled:opacity-40 sm:min-h-9">
            Send
          </button>
        )}
      </div>
    </form>
  );
});
