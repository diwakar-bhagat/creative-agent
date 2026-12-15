/** Upload limits shared by the browser (checked before upload) and the server (enforced). */
export const LIMIT_MB = { image: 20, video: 100 } as const;

export function uploadKind(contentType: string): "image" | "video" | null {
  if (contentType.startsWith("image/svg")) return null; // SVG can carry script
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("video/")) return "video";
  return null;
}

/** null when allowed, otherwise the limit in MB that was exceeded. */
export function overLimit(contentType: string, size: number): number | null {
  const kind = uploadKind(contentType);
  if (!kind) return null;
  return size > LIMIT_MB[kind] * 1024 * 1024 ? LIMIT_MB[kind] : null;
}
