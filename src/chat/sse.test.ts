import { expect, test } from "vitest";
import { readSse } from "./sse";
import type { StreamEvent } from "../shared/types";

test("readSse splits events across chunk boundaries", async () => {
  const a = JSON.stringify({ type: "detached", responseId: "r1" });
  const b = JSON.stringify({ type: "error", code: "x", message: "multi\nline? no" });
  const wire = `: ping\n\ndata: ${a}\n\ndata: ${b}\n\n`;
  const chunks = [wire.slice(0, 7), wire.slice(7, 20), wire.slice(20, 41), wire.slice(41)];
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      chunks.forEach((x) => c.enqueue(enc.encode(x)));
      c.close();
    },
  });
  const got: StreamEvent[] = [];
  await readSse(new Response(body), (e) => got.push(e), new AbortController().signal);
  expect(got).toEqual([JSON.parse(a), JSON.parse(b)]);
});
