import { setAccount } from "./account";
import { beforeEach, expect, test } from "vitest";
import { getChat, groupByDay, listChats, upsertChat, type ChatMeta } from "./history";

beforeEach(() => localStorage.clear());

test("groupByDay buckets Today/Yesterday/Earlier", () => {
  const now = new Date(2026, 11, 15, 10, 0).getTime();
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
  const list: ChatMeta[] = [
    { id: "a", token: "t", title: "A", updatedAt: at(15, 1) },
    { id: "b", token: "t", title: "B", updatedAt: at(14, 23) },
    { id: "c", token: "t", title: "C", updatedAt: at(10, 9) },
    { id: "d", token: "t", title: "D", updatedAt: at(15, 9) },
  ];
  const g = groupByDay(list, now);
  expect(g.map((x) => x.label)).toEqual(["Today", "Yesterday", "Earlier"]);
  expect(g[0].items.map((i) => i.id)).toEqual(["d", "a"]);
  expect(g[1].items.map((i) => i.id)).toEqual(["b"]);
  expect(g[2].items.map((i) => i.id)).toEqual(["c"]);
  expect(groupByDay([], now)).toEqual([]);
});

test("upsert merges by id and lists newest first; bad storage reads as empty", () => {
  upsertChat({ id: "a", token: "t", title: "A", updatedAt: 1 });
  upsertChat({ id: "b", token: "t", title: "B", updatedAt: 2 });
  upsertChat({ id: "a", token: "t", title: "A", updatedAt: 3, activeResponseId: "r" });
  expect(listChats().map((c) => c.id)).toEqual(["a", "b"]);
  expect(getChat("a")?.activeResponseId).toBe("r");
  localStorage.setItem("ca_chats_v1", "{not json");
  expect(listChats()).toEqual([]);
});

test("each login has its own list in one browser", () => {
  setAccount("reviewer");
  upsertChat({ id: "a", token: "t", title: "Reviewer's", updatedAt: 1 });
  setAccount("diwakar");
  expect(listChats()).toEqual([]);
  setAccount("reviewer");
  expect(listChats().map((c) => c.id)).toEqual(["a"]);
  setAccount(null);
});
