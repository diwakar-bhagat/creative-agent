// @vitest-environment node
import { describe, expect, test } from "vitest";
import { createMockSource } from "./mock-source.js";
import type { AgentSnapshot } from "../../src/shared/types.js";

async function collect(it: AsyncIterable<AgentSnapshot>): Promise<AgentSnapshot[]> {
  const out: AgentSnapshot[] = [];
  for await (const s of it) out.push(s);
  return out;
}

const never = () => new AbortController().signal;

describe("mock source", () => {
  test("mock run yields fixture snapshots in order", async () => {
    const src = createMockSource({ delayMs: 0 });
    const { id } = await src.createConversation("t");
    const snaps = await collect(src.run({ conversationId: id, text: "a cup on linen", attachments: [], signal: never() }));
    expect(snaps).toHaveLength(6);
    expect(snaps.map((s) => s.fal.phase)).toEqual(["queued", "running", "running", "running", "running", "finished"]);
    expect(new Set(snaps.map((s) => s.id)).size).toBe(1);
    expect(snaps[0].fal.conversation_id).toBe(id);
    expect(snaps.at(-1)!.status).toBe("completed");
  });

  test("mock dropped run can be attached and finishes", async () => {
    const src = createMockSource({ delayMs: 0 });
    const { id } = await src.createConversation("t");
    const first = await collect(src.run({ conversationId: id, text: "drop this video", attachments: [], signal: never() }));
    expect(first).toHaveLength(3);
    expect(first.at(-1)!.fal.phase).toBe("running");
    const h = await src.history(id);
    expect(h.activeResponseIds).toEqual([first[0].id]);
    const rest = await collect(src.attach(first[0].id, never()));
    expect(rest.at(-1)!.fal.phase).toBe("finished");
    expect(rest.at(-1)!.status).toBe("completed");
    expect((await src.history(id)).activeResponseIds).toEqual([]);
  });

  test("mock answer resumes question fixture to a result", async () => {
    const src = createMockSource({ delayMs: 0 });
    const { id } = await src.createConversation("t");
    const ask = await collect(src.run({ conversationId: id, text: "which style for a poster?", attachments: [], signal: never() }));
    expect(ask.at(-1)!.fal.phase).toBe("waiting_for_input");
    const rid = ask[0].id;
    await src.answer(rid, { input_request_id: "ir_1", answer: { kind: "answers", answers: [{ question_id: "q_1", selected_option_ids: ["o_clean"] }] } }, "k1");
    const after = await collect(src.attach(rid, never()));
    const end = after.at(-1)!;
    expect(end.status).toBe("completed");
    expect(end.output.some((o) => o.type === "fal.artifact")).toBe(true);
    const h = await src.history(id);
    expect(h.userTurns).toEqual([{ text: "which style for a poster?", attachments: [] }]);
    expect(h.snapshots).toHaveLength(1);
    expect(h.snapshots[0].status).toBe("completed");
  });

  test("abort stops iteration", async () => {
    const src = createMockSource({ delayMs: 5 });
    const { id } = await src.createConversation("t");
    const ac = new AbortController();
    const got: AgentSnapshot[] = [];
    for await (const s of src.run({ conversationId: id, text: "a video", attachments: [], signal: ac.signal })) {
      got.push(s);
      if (got.length === 2) ac.abort();
    }
    expect(got).toHaveLength(2);
  });

  test("cancel ends a running response as cancelled", async () => {
    const src = createMockSource({ delayMs: 0 });
    const { id } = await src.createConversation("t");
    const first = await collect(src.run({ conversationId: id, text: "drop", attachments: [], signal: never() }));
    await src.cancel(first[0].id);
    const after = await collect(src.attach(first[0].id, never()));
    expect(after.at(-1)).toMatchObject({ status: "cancelled", fal: { phase: "finished" } });
  });

  test("unknown response id throws not-found", async () => {
    const src = createMockSource({ delayMs: 0 });
    await expect(collect(src.attach("nope", never()))).rejects.toThrow(/not-found/);
  });
});
