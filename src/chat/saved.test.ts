import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setAccount } from "./account";
import { mergeTurns, savedTurns, saveTurns } from "./saved";
import type { Turn } from "./useChat";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  setAccount(null);
});
const turn = (id: string, text = id): Turn => ({ key: id, responseId: id, user: { kind: "user", id: `${id}:user`, text, attachments: [] }, items: [] });

test("keeps finished turns and leaves out one that never reached the agent", () => {
  saveTurns("c1", [turn("r1"), { ...turn("x"), responseId: undefined }]);
  expect(savedTurns("c1").map((t) => t.key)).toEqual(["r1"]);
  expect(savedTurns("other")).toEqual([]);
});

test("broken storage reads as no copy", () => {
  localStorage.setItem("ca_turns_v1:c1", "{nope");
  expect(savedTurns("c1")).toEqual([]);
});

test("drops the oldest copies past 30 chats", () => {
  for (let i = 0; i < 31; i++) saveTurns(`c${i}`, [turn("r")], i);
  expect(savedTurns("c0")).toEqual([]);
  expect(savedTurns("c1")).toHaveLength(1);
  expect(savedTurns("c30")).toHaveLength(1);
});

test("the server's version of a turn wins, and turns it forgot stay", () => {
  const merged = mergeTurns([turn("r1", "old"), turn("r2", "old")], [turn("r2", "new"), turn("r3", "new")]);
  expect(merged.map((t) => [t.key, t.user.text])).toEqual([["r1", "old"], ["r2", "new"], ["r3", "new"]]);
});

test("a tab with an older view of the chat adds its turn and drops nobody else's", () => {
  saveTurns("c1", [turn("r1"), turn("r2"), turn("r3")]);
  saveTurns("c1", [turn("r1"), turn("r4")]);
  expect(savedTurns("c1").map((t) => t.key)).toEqual(["r1", "r2", "r3", "r4"]);
});

test("another login can't read a copy", () => {
  setAccount("reviewer");
  saveTurns("c1", [turn("r1")]);
  setAccount("diwakar");
  expect(savedTurns("c1")).toEqual([]);
});

test("full storage drops the oldest copy and tries again", () => {
  saveTurns("old", [turn("r")], 1);
  saveTurns("newer", [turn("r")], 2);
  const set = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k, v) {
    if (this.length >= 2) throw new DOMException("full", "QuotaExceededError");
    set.call(this, k, v);
  });
  saveTurns("c3", [turn("r")], 3);
  expect(savedTurns("old")).toEqual([]);
  expect(savedTurns("newer")).toHaveLength(1);
  expect(savedTurns("c3")).toHaveLength(1);
});
