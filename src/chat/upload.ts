/** Uploads one file straight to fal storage (or the mock store) with progress. */
import { overLimit, uploadKind } from "../shared/limits";
import type { AttachmentRef } from "../shared/types";

export class UploadError extends Error {
  constructor(
    readonly code: "too-large" | "unsupported" | "failed",
    readonly limitMb?: number,
  ) {
    super(
      code === "too-large"
        ? limitMb === 100
          ? "Videos up to 100 MB"
          : `Images up to ${limitMb} MB`
        : code === "unsupported"
          ? "Images and videos only"
          : "Upload failed. Try again.",
    );
  }
}

export async function uploadFile(
  file: File,
  ctx: { chat: string; token: string },
  onProgress: (pct: number) => void,
  signal?: AbortSignal,
): Promise<AttachmentRef> {
  const contentType = file.type;
  const kind = uploadKind(contentType);
  if (!kind) throw new UploadError("unsupported");
  const limit = overLimit(contentType, file.size);
  if (limit) throw new UploadError("too-large", limit);

  const r = await fetch("/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...ctx, fileName: file.name, contentType, size: file.size }),
    signal,
  });
  if (r.status === 413) throw new UploadError("too-large", ((await r.json()) as { limitMb: number }).limitMb);
  if (r.status === 415) throw new UploadError("unsupported");
  if (!r.ok) throw new UploadError("failed");
  const { uploadUrl, fileUrl } = (await r.json()) as { uploadUrl: string; fileUrl: string };

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new UploadError("failed")));
    xhr.onerror = () => reject(new UploadError("failed"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });

  return kind === "image"
    ? { kind: "image", url: fileUrl, mimeType: contentType, name: file.name }
    : { kind: "file", url: fileUrl, mimeType: contentType, name: file.name };
}
