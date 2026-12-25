// @vitest-environment node
import { beforeEach, expect, test } from "vitest";
import { chatToken, hashPassword, sessionCookie, startSession } from "../_lib/auth.js";
import { POST } from "./uploads.js";
import { GET as getPut, PUT } from "./uploads/mock-put.js";

process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
process.env.LOGINS = `reviewer:${await hashPassword("tram-42-window")}`;
beforeEach(() => {
  process.env.FAL_MODE = "mock";
  delete process.env.VERCEL_ENV;
});

const cookie = sessionCookie({ ...startSession("reviewer"), ownerId: "o1" }).split(";")[0];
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
  await PUT(new Request(`http://x${uploadUrl}`, { method: "PUT", headers: { cookie, "content-type": "image/png" }, body: new Uint8Array([1, 2, 3]) }));
  const got = await getPut(new Request(`http://x${fileUrl}`));
  expect(got.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await got.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
});

const put = (type: string, body: Uint8Array<ArrayBuffer>, withCookie = true) =>
  PUT(new Request("http://x/api/uploads/mock-put?id=u1", { method: "PUT", headers: { ...(withCookie ? { cookie } : {}), "content-type": type }, body }));

test("mock store needs a session, takes only image and video, and caps the size", async () => {
  expect((await put("image/png", new Uint8Array([1]), false)).status).toBe(401);
  expect((await put("text/html", new TextEncoder().encode("<script>alert(1)</script>"))).status).toBe(415);
  expect((await put("image/svg+xml", new TextEncoder().encode("<svg/>"))).status).toBe(415);
  expect((await put("image/png", new Uint8Array(21 * 1024 * 1024))).status).toBe(413);
});

test("mock store serves files as downloads that browsers won't sniff", async () => {
  await put("image/png", new Uint8Array([1, 2]));
  const got = await getPut(new Request("http://x/api/uploads/mock-put?id=u1"));
  expect(got.headers.get("x-content-type-options")).toBe("nosniff");
  expect(got.headers.get("content-disposition")).toBe("attachment");
});

test("mock store is off on a deployment", async () => {
  process.env.VERCEL_ENV = "production";
  expect((await put("image/png", new Uint8Array([1]))).status).toBe(404);
  expect((await getPut(new Request("http://x/api/uploads/mock-put?id=u1"))).status).toBe(404);
});

test("a mock deployment tells the browser to keep the file", async () => {
  process.env.VERCEL_ENV = "production";
  const r = await POST(req({ ...base, fileName: "a.png", contentType: "image/png", size: 3 }));
  expect(await r.json()).toEqual({ keepLocal: true });
});
