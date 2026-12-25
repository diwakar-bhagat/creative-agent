/** Locks data so the browser can carry it but only this server can open it (AES-256-GCM), until it runs out. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const TTL_MS = 24 * 60 * 60 * 1000;

function key(): Buffer {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return createHash("sha256").update(`seal:${s}`).digest();
}

/** `kind` is checked on opening, so one kind of lock can't be used as another. */
export function seal(kind: string, data: Buffer): string {
  const iv = randomBytes(12);
  const until = Buffer.alloc(8);
  until.writeDoubleBE(Date.now() + TTL_MS);
  const c = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(kind));
  const body = Buffer.concat([c.update(until), c.update(data), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

/** The data, or null if it was changed, is another kind or has run out. */
export function unseal(kind: string, sealed: unknown): Buffer | null {
  if (typeof sealed !== "string") return null;
  const all = Buffer.from(sealed, "base64url");
  if (all.length < 36) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(), all.subarray(0, 12)).setAAD(Buffer.from(kind));
    d.setAuthTag(all.subarray(12, 28));
    const body = Buffer.concat([d.update(all.subarray(28)), d.final()]);
    return body.readDoubleBE(0) > Date.now() ? body.subarray(8) : null;
  } catch {
    return null;
  }
}
