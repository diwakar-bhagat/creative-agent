/** What a visitor made or typed before signing in, so signing in doesn't lose it. This tab only. */
import type { FreeModel } from "../shared/free-models";

/** A picture made before signing in: a tiny preview, and a copy only the server can open. */
export type Locked = { preview: string; sealed: string; title: string; video: boolean; steps: string[]; model: FreeModel };

export type Kept = { prompt: string; image?: string; model?: FreeModel; locked?: Locked; /** Where to go after signing in. */ to?: "/try"; /** They already asked for it: make it as soon as they are signed in. */ go?: true };

const KEY = "ca_kept_v1";
let memory: Kept | null = null;

export function keep(k: Kept): void {
  memory = k;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    // Too big or blocked: it still lasts until the page reloads.
  }
}

export function readKept(): Kept | null {
  if (memory) return memory;
  try {
    const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept | null;
    return k && typeof k.prompt === "string" ? k : null;
  } catch {
    return null;
  }
}

export function clearKept(): void {
  memory = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
}

/** A data URL as a file, for the message box's normal upload. */
export function toFile(dataUrl: string): File {
  const [head, data] = dataUrl.split(",");
  const type = head.slice(5, head.indexOf(";"));
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new File([bytes], `picture.${type.split("/")[1]}`, { type });
}
