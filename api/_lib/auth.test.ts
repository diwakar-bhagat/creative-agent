// @vitest-environment node
import { beforeEach, describe, expect, test } from "vitest";
import {
  chatToken,
  checkInvite,
  readSession,
  requireSession,
  sessionCookie,
  signSession,
  takeRun,
  verifyChatToken,
  type Session,
} from "./auth.js";

beforeEach(() => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef0123456789abcdef";
  process.env.INVITE_CODES = "Tram-42, coffee-7";
});

const s: Session = { ownerId: "owner_a", day: "2026-12-15", runs: 2 };
const req = (cookie?: string) => new Request("http://x/api", { headers: cookie ? { cookie } : {} });

describe("session", () => {
  test("round-trips a session", () => {
    const cookie = sessionCookie(s).split(";")[0];
    expect(readSession(req(`other=1; ${cookie}`))).toEqual(s);
    expect(sessionCookie(s)).toMatch(/HttpOnly/);
    expect(sessionCookie(s)).toMatch(/SameSite=Lax/);
  });

  test("tampered cookie reads as null", () => {
    const value = signSession(s);
    const [body, mac] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ ...s, runs: 0 })).toString("base64url");
    expect(readSession(req(`ca_session=${forged}.${mac}`))).toBeNull();
    expect(readSession(req(`ca_session=${body}.AAAA`))).toBeNull();
    expect(readSession(req("ca_session=garbage"))).toBeNull();
    expect(readSession(req())).toBeNull();
  });

  test("requireSession answers 401 no-session", async () => {
    const r = requireSession(req());
    expect(r).toBeInstanceOf(Response);
    expect((r as Response).status).toBe(401);
    expect(await (r as Response).json()).toEqual({ code: "no-session" });
  });
});

describe("chat tokens", () => {
  test("rejects token for another owner", () => {
    const t = chatToken("owner_a", "conv_1");
    expect(verifyChatToken("owner_a", "conv_1", t)).toBe(true);
    expect(verifyChatToken("owner_b", "conv_1", t)).toBe(false);
    expect(verifyChatToken("owner_a", "conv_2", t)).toBe(false);
    expect(verifyChatToken("owner_a", "conv_1", "")).toBe(false);
    expect(verifyChatToken("owner_a", "conv_1", "short")).toBe(false);
  });
});

describe("takeRun", () => {
  test("takeRun allows 5 then daily-limit", () => {
    let cur: Session = { ownerId: "o", day: "2026-12-15", runs: 0 };
    for (let i = 0; i < 5; i++) {
      const r = takeRun(cur, "2026-12-15");
      if (!r.ok) throw new Error(`run ${i + 1} refused`);
      cur = r.next;
    }
    expect(cur.runs).toBe(5);
    expect(takeRun(cur, "2026-12-15")).toEqual({ ok: false, reason: "daily-limit" });
  });

  test("takeRun resets on a new day", () => {
    const r = takeRun({ ownerId: "o", day: "2026-12-14", runs: 5 }, "2026-12-15");
    expect(r).toEqual({ ok: true, next: { ownerId: "o", day: "2026-12-15", runs: 1 } });
  });
});

describe("checkInvite", () => {
  test("checkInvite ignores case and spaces, rejects empty INVITE_CODES", () => {
    expect(checkInvite("  tram-42 ")).toBe(true);
    expect(checkInvite("COFFEE-7")).toBe(true);
    expect(checkInvite("tram")).toBe(false);
    expect(checkInvite("")).toBe(false);
    process.env.INVITE_CODES = "";
    expect(checkInvite("")).toBe(false);
    expect(checkInvite("tram-42")).toBe(false);
  });
});
