import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { UploadError, uploadFile } from "./upload";

class FakeXhr {
  static last: FakeXhr;
  upload = { onprogress: null as null | ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) };
  onload: null | (() => void) = null;
  onerror: null | (() => void) = null;
  status = 0;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  constructor() {
    FakeXhr.last = this;
  }
  open(m: string, u: string) {
    this.method = m;
    this.url = u;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  send() {
    this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
    this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
    this.status = 200;
    this.onload?.();
  }
  abort() {}
}

beforeEach(() => {
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ uploadUrl: "https://up.example/put", fileUrl: "https://cdn.example/f" }), { status: 200 })),
  );
});
afterEach(() => vi.unstubAllGlobals());

const ctx = { chat: "conv_1", token: "tok" };

test("uploadFile reports progress and returns image ref for image/*", async () => {
  const seen: number[] = [];
  const ref = await uploadFile(new File(["x"], "cup.png", { type: "image/png" }), ctx, (p) => seen.push(p));
  expect(seen).toEqual([50, 100]);
  expect(ref).toEqual({ kind: "image", url: "https://cdn.example/f", mimeType: "image/png", name: "cup.png" });
  expect(FakeXhr.last.method).toBe("PUT");
  expect(FakeXhr.last.url).toBe("https://up.example/put");
  expect(FakeXhr.last.headers["Content-Type"]).toBe("image/png");
});

test("returns file ref for video/*", async () => {
  const ref = await uploadFile(new File(["x"], "clip.mp4", { type: "video/mp4" }), ctx, () => {});
  expect(ref).toMatchObject({ kind: "file", mimeType: "video/mp4" });
});

test("too large is refused before any request", async () => {
  const big = new File(["x"], "clip.mp4", { type: "video/mp4" });
  Object.defineProperty(big, "size", { value: 101 * 1024 * 1024 });
  await expect(uploadFile(big, ctx, () => {})).rejects.toMatchObject({ code: "too-large", limitMb: 100 });
  expect(fetch).not.toHaveBeenCalled();
  expect(new UploadError("too-large", 100).message).toBe("Videos up to 100 MB");
});

test("on the mock site nothing is uploaded: a picture becomes a small preview, a video keeps its name", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ keepLocal: true }), { status: 200 })));
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 1600, height: 800, close() {} })));
  const send = vi.spyOn(FakeXhr.prototype, "send");
  const size: number[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: (_: unknown, _x: number, _y: number, w: number, h: number) => size.push(w, h) } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,AA");
  const img = await uploadFile(new File(["x"], "cup.png", { type: "image/png" }), ctx, () => {});
  expect(img).toEqual({ kind: "image", url: "data:image/jpeg;base64,AA", mimeType: "image/png", name: "cup.png" });
  expect(size).toEqual([320, 160]);
  expect(await uploadFile(new File(["x"], "clip.mp4", { type: "video/mp4" }), ctx, () => {})).toEqual({ kind: "file", url: "", mimeType: "video/mp4", name: "clip.mp4" });
  expect(send).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test("a picture the browser can't read still attaches, by name", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ keepLocal: true }), { status: 200 })));
  vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("no"))));
  expect(await uploadFile(new File(["x"], "a.heic", { type: "image/heic" }), ctx, () => {})).toMatchObject({ kind: "image", url: "", name: "a.heic" });
});
