// @vitest-environment node
import { beforeEach, expect, test } from "vitest";
import { chatToken, sessionCookie } from "./_lib/auth";
import { POST } from "./uploads";
import { GET as getPut, PUT } from "./uploads/mock-put";

process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
beforeEach(() => {
  process.env.FAL_MODE = "mock";
});

const cookie = sessionCookie({ ownerId: "o1", day: "2026-12-15", runs: 0 }).split(";")[0];
const req = (b: object) =>
  new Request("http://x/api/uploads", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(b) });
const base = { chat: "conv_1", token: chatToken("o1", "conv_1") };

test("too-large video returns 413 with limitMb 100", async () => {
  const r = await POST(req({ ...base, fileName: "a.mp4", contentType: "video/mp4", size: 101 * 1024 * 1024 }));
  expect(r.status).toBe(413);
  expect(await r.json()).toEqual({ code: "too-large", limitMb: 100 });
  const img = await POST(req({ ...base, fileName: "a.png", contentType: "image/png", size: 21 * 1024 * 1024 }));
  expect(await img.json()).toEqual({ code: "too-large", limitMb: 20 });
});

test("rejects other file types and foreign chats", async () => {
  expect((await POST(req({ ...base, fileName: "a.pdf", contentType: "application/pdf", size: 10 }))).status).toBe(415);
  expect((await POST(req({ ...base, token: "nope", fileName: "a.png", contentType: "image/png", size: 10 }))).status).toBe(404);
});

test("mock upload round-trips the bytes", async () => {
  const r = await POST(req({ ...base, fileName: "a.png", contentType: "image/png", size: 3 }));
  const { uploadUrl, fileUrl } = await r.json();
  expect(uploadUrl).toMatch(/^\/api\/uploads\/mock-put\?id=/);
  await PUT(new Request(`http://x${uploadUrl}`, { method: "PUT", headers: { "content-type": "image/png" }, body: new Uint8Array([1, 2, 3]) }));
  const got = await getPut(new Request(`http://x${fileUrl}`));
  expect(got.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await got.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
});
