/** Checks what a browser says is attached, before any of it reaches fal. */
import type { AttachmentRef } from "./types.js";

const MAX = 4;
const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : undefined);

/** `demo`: files stay in the browser there, so an attachment may be a small local copy or have no address. */
export function cleanAttachments(given: unknown, demo: boolean): AttachmentRef[] {
  if (!Array.isArray(given)) return [];
  return given.slice(0, MAX).flatMap((a): AttachmentRef[] => {
    if (!a || typeof a !== "object") return [];
    const { kind, artifactId, name, mimeType } = a as Record<string, unknown>;
    const url = text((a as { url?: unknown }).url, demo ? 500_000 : 4000);
    if (kind === "artifact") {
      const id = text(artifactId, 200);
      return id ? [{ kind, artifactId: id }] : [];
    }
    const allowed = url !== undefined && (/^https:\/\//i.test(url) || (demo && (url === "" || /^(data:(image|video)\/|\/api\/uploads\/)/i.test(url))));
    const type = text(mimeType, 100);
    if ((kind !== "image" && kind !== "file") || !allowed || !type) return [];
    return [{ kind, url, mimeType: type, ...(text(name, 200) !== undefined && { name: text(name, 200) }) }];
  });
}
