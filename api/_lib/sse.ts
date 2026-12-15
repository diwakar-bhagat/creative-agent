/**
 * Writes StreamEvents as Server-Sent Events. Pings every 15 s so proxies keep the
 * connection open, and detaches before the function's time limit: the browser then
 * re-attaches by response id, and the run itself keeps going on fal's side.
 */
import type { StreamEvent } from "../../src/shared/types.js";

export type SseOptions = {
  pingMs?: number;
  maxMs?: number;
  /** Stops the upstream iteration when the browser leaves or time runs out. */
  abort?: AbortController;
  /** The event to send when time runs out (usually `detached` with the current response id). */
  onTimeout?: () => StreamEvent | null;
  /** An event already pulled from the source, sent first. */
  first?: StreamEvent;
};

export function sseResponse(source: AsyncIterable<StreamEvent>, init: ResponseInit = {}, opts: SseOptions = {}): Response {
  const { pingMs = 15_000, maxMs = 280_000, abort = new AbortController(), onTimeout, first } = opts;
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => {
        if (!closed) controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        clearTimeout(deadline);
        controller.close();
      };
      timer = setInterval(() => !closed && controller.enqueue(enc.encode(": ping\n\n")), pingMs);
      deadline = setTimeout(() => {
        const e = onTimeout?.();
        if (e) send(e);
        abort.abort();
        close();
      }, maxMs);
      try {
        if (first) send(first);
        for await (const e of source) {
          if (closed) break;
          send(e);
        }
      } catch (e) {
        if (!abort.signal.aborted) send({ type: "error", code: "stream", message: (e as Error).message });
      } finally {
        close();
      }
    },
    cancel() {
      closed = true;
      clearInterval(timer);
      clearTimeout(deadline);
      abort.abort();
    },
  });

  const headers = new Headers(init.headers);
  headers.set("content-type", "text/event-stream; charset=utf-8");
  headers.set("cache-control", "no-store, no-transform");
  headers.set("x-accel-buffering", "no");
  return new Response(stream, { ...init, headers });
}
