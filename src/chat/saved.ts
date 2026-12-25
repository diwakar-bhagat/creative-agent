/**
 * A copy of each chat's thread in this browser, so a past chat opens even when the server
 * can't bring it back: a mock server that restarted, or fal being out of reach.
 * The server's version always wins where it has one.
 */
import { accountKey } from "./account";
import type { Turn } from "./useChat";

const PREFIX = "ca_turns_v1:";
const keyOf = (chatId: string) => accountKey(PREFIX + chatId);
/** Copies are small (text and links, no media), but storage is about 5 MB. */
const MAX_CHATS = 30;

type Saved = { at: number; turns: Turn[] };

function read(key: string): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? "null") as Saved | null;
    return s && typeof s.at === "number" && Array.isArray(s.turns) ? s : null;
  } catch {
    return null;
  }
}

export function savedTurns(chatId: string): Turn[] {
  return read(keyOf(chatId))?.turns ?? [];
}

/** Every login's copies, newest first: they share one browser's storage. */
function copies(): string[] {
  const all = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX));
  return all.map((k) => ({ k, at: read(k)?.at ?? 0 })).sort((a, b) => b.at - a.at).map((c) => c.k);
}

/**
 * Adds these turns to the chat's copy. Turns another tab saved stay. Turns without a response
 * never reached the agent, so they are not part of the chat.
 */
export function saveTurns(chatId: string, turns: Turn[], now = Date.now()): void {
  const mine = turns.filter((t) => t.responseId);
  if (!mine.length) return;
  const fresh = new Map(mine.map((t) => [t.responseId, t]));
  const before = savedTurns(chatId);
  const known = new Set(before.map((t) => t.responseId));
  const all = [...before.map((t) => fresh.get(t.responseId) ?? t), ...mine.filter((t) => !known.has(t.responseId))];
  const key = keyOf(chatId);
  const value = JSON.stringify({ at: now, turns: all } satisfies Saved);
  try {
    // When storage is full, the oldest copies make room.
    for (;;) {
      try {
        localStorage.setItem(key, value);
        break;
      } catch (e) {
        const oldest = copies().filter((k) => k !== key).at(-1);
        if (!oldest) throw e;
        localStorage.removeItem(oldest);
      }
    }
    for (const k of copies().slice(MAX_CHATS)) localStorage.removeItem(k);
  } catch {
    // Storage blocked: the chat still works, it just has no copy here.
  }
}

/** The server's turns, in its order, after any it no longer has. */
export function mergeTurns(saved: Turn[], server: Turn[]): Turn[] {
  const known = new Set(server.map((t) => t.responseId));
  return [...saved.filter((t) => !known.has(t.responseId)), ...server];
}
