import { accountKey } from "./account";

/**
 * This browser's chat list, one per login. fal's own conversation list is never shown: every
 * login shares one fal account, so it would hold everyone's chats.
 */
export type ChatMeta = {
  id: string;
  token: string;
  title: string;
  updatedAt: number;
  activeResponseId?: string;
  /** What the chat has cost so far, as fal last reported it. Missing on chats from older versions. */
  spentUsd?: number;
  /** What it made, e.g. "2 images · 1 video". */
  summary?: string;
};

const KEY = "ca_chats_v1";
const MAX = 100;

export function listChats(): ChatMeta[] {
  try {
    const raw = JSON.parse(localStorage.getItem(accountKey(KEY)) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return (raw as ChatMeta[]).filter((c) => c && typeof c.id === "string").sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function getChat(id: string): ChatMeta | undefined {
  return listChats().find((c) => c.id === id);
}

export function upsertChat(m: ChatMeta): void {
  const rest = listChats().filter((c) => c.id !== m.id);
  const next = [m, ...rest].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX);
  try {
    localStorage.setItem(accountKey(KEY), JSON.stringify(next));
  } catch {
    // Storage full or blocked: history is a convenience, the chat still works.
  }
  window.dispatchEvent(new Event("ca-chats"));
}

export function patchChat(id: string, patch: Partial<ChatMeta>): void {
  const cur = getChat(id);
  if (cur) upsertChat({ ...cur, ...patch });
}

type Label = "Today" | "Yesterday" | "Earlier";

export function groupByDay(list: ChatMeta[], now: number): { label: Label; items: ChatMeta[] }[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const today = start.getTime();
  const yesterday = today - 24 * 60 * 60 * 1000;
  const groups: Record<Label, ChatMeta[]> = { Today: [], Yesterday: [], Earlier: [] };
  for (const c of [...list].sort((a, b) => b.updatedAt - a.updatedAt)) {
    groups[c.updatedAt >= today ? "Today" : c.updatedAt >= yesterday ? "Yesterday" : "Earlier"].push(c);
  }
  return (["Today", "Yesterday", "Earlier"] as Label[]).filter((l) => groups[l].length).map((label) => ({ label, items: groups[label] }));
}
