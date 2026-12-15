/**
 * Mock mode only, and only on a local machine: keeps uploaded bytes in this process's memory
 * and serves them back. A deployment never serves it (its functions don't share memory, and
 * an open file store on the app's own origin would be an XSS hole).
 */
import { readSession } from "../../_lib/auth.js";
import { overLimit, uploadKind } from "../../../src/shared/limits.js";

const g = globalThis as { __mockFiles?: Map<string, { type: string; bytes: ArrayBuffer }> };
const files = (g.__mockFiles ??= new Map());
const MAX_FILES = 50;

const off = () => process.env.FAL_MODE !== "mock" || Boolean(process.env.VERCEL_ENV);

export async function PUT(req: Request): Promise<Response> {
  if (off()) return new Response(null, { status: 404 });
  if (!readSession(req)) return new Response(null, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return new Response(null, { status: 400 });
  const type = req.headers.get("content-type") ?? "";
  if (!uploadKind(type)) return new Response(null, { status: 415 });
  const bytes = await req.arrayBuffer();
  if (overLimit(type, bytes.byteLength)) return new Response(null, { status: 413 });
  if (files.size >= MAX_FILES) files.delete(files.keys().next().value!);
  files.set(id, { type, bytes });
  return new Response(null, { status: 200 });
}

export async function GET(req: Request): Promise<Response> {
  if (off()) return new Response(null, { status: 404 });
  const f = files.get(new URL(req.url).searchParams.get("id") ?? "");
  if (!f) return new Response(null, { status: 404 });
  return new Response(f.bytes, {
    headers: {
      "content-type": f.type,
      "x-content-type-options": "nosniff",
      "content-disposition": "attachment",
      "cache-control": "private, max-age=3600",
    },
  });
}
