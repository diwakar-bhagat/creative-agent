import { beforeEach, expect, test } from "vitest";
import { GET, POST } from "../router.js";

const B = "http://localhost";
beforeEach(() => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
  process.env.INVITE_CODES = "tram-42";
});

test("the rewrite's __path picks the route, and the handler sees the real path", async () => {
  const r = await POST(
    new Request(`${B}/api/router?__path=session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "tram-42" }) }),
  );
  expect(r.status).toBe(204);
  expect(r.headers.get("set-cookie")).toMatch(/^ca_session=/);
});

test("a request that arrives with its own path works too", async () => {
  const r = await GET(new Request(`${B}/api/session`));
  expect(r.status).toBe(401);
});

test("an unknown path is 404 and a wrong method is 405", async () => {
  expect((await GET(new Request(`${B}/api/router?__path=nope`))).status).toBe(404);
  expect((await GET(new Request(`${B}/api/router?__path=pollo/runs`))).status).toBe(405);
});
