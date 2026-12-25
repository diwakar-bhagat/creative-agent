import { useEffect, useRef, useState } from "react";
import type { Move } from "../shared/moves";

export type Version = { id: number; label: string; /** Missing while it is being made. */ url?: string; ref?: string };
type Reply = { code?: string; image?: string; mimeType?: string; ref?: string; left?: number };

const LABELS: Record<Move, string> = { night: "Night", closer: "Closer", angle: "New angle", setting: "New setting", light: "New light" };
const ERRORS: Record<string, string> = {
  "daily-limit": "You've made all of today's free pictures. They come back at midnight UTC.",
  "used-up": "Today's free pictures are used up. They come back at midnight UTC.",
  "bad-move": "This picture is over a day old, so it can't be changed. Make a new one.",
  busy: "The free model is busy. Try that again in a moment.",
};

/** The first picture and everything made from it. */
export function useVersions(url: string | undefined, sealedRef: string | undefined, onLeft: (left: number) => void) {
  const [list, setList] = useState<Version[]>([]);
  const [at, setAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const next = useRef(1);
  /** Goes up when the first picture changes, so late answers for the old one are dropped. */
  const round = useRef(0);

  useEffect(() => {
    round.current++;
    setList(url ? [{ id: 0, label: "First", url, ref: sealedRef }] : []);
    setAt(0);
    setError(null);
    return () => {
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- a counter, not an element: the newest value is the point
      round.current++;
    };
  }, [url, sealedRef]);

  const shown = list.find((v) => v.id === at);
  const making = list.filter((v) => !v.url);

  async function one(move: Move, id: number, from: string, show: boolean, mine: number) {
    let b: Reply = {};
    let ok = false;
    try {
      const r = await fetch("/api/try/change", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: from, move }) });
      b = (await r.json().catch(() => ({}))) as Reply;
      ok = r.ok && Boolean(b.image);
    } catch {
      b = { code: "offline" };
    }
    if (mine !== round.current) return;
    if (!ok) {
      setList((l) => l.filter((v) => v.id !== id));
      setError(b.code === "offline" ? "You seem to be offline. Try again." : (ERRORS[b.code ?? ""] ?? "Unable to make that one. Try again."));
      if (b.code === "daily-limit") onLeft(0);
      return;
    }
    setList((l) => l.map((v) => (v.id === id ? { ...v, url: `data:${b.mimeType ?? "image/jpeg"};base64,${b.image}`, ref: b.ref } : v)));
    if (show) setAt(id);
    if (typeof b.left === "number") onLeft(b.left);
  }

  /** One move opens when it's done. Several fill in below, so the picture being looked at stays put. */
  function run(moves: Move[]) {
    if (!shown?.ref || making.length) return;
    const from = shown.ref;
    setError(null);
    const fresh = moves.map((move) => ({ move, id: next.current++ }));
    setList((l) => [...l, ...fresh.map(({ move, id }) => ({ id, label: LABELS[move] }))]);
    for (const f of fresh) void one(f.move, f.id, from, moves.length === 1, round.current);
  }

  return { list, shown, making, error, run, pick: setAt };
}
