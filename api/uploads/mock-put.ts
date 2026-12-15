/** Mock mode only: keeps uploaded bytes in this process's memory and serves them back. */
const g = globalThis as { __mockFiles?: Map<string, { type: string; bytes: ArrayBuffer }> };
const files = (g.__mockFiles ??= new Map());
const MAX_FILES = 50;

export async function PUT(req: Request): Promise<Response> {
  if (process.env.FAL_MODE !== "mock") return new Response(null, { status: 404 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return new Response(null, { status: 400 });
  if (files.size >= MAX_FILES) files.delete(files.keys().next().value!);
  files.set(id, { type: req.headers.get("content-type") ?? "application/octet-stream", bytes: await req.arrayBuffer() });
  return new Response(null, { status: 200 });
}

export async function GET(req: Request): Promise<Response> {
  const f = files.get(new URL(req.url).searchParams.get("id") ?? "");
  if (!f) return new Response(null, { status: 404 });
  return new Response(f.bytes, { headers: { "content-type": f.type, "cache-control": "private, max-age=3600" } });
}
