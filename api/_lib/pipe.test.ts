import { describe, expect, test, vi } from "vitest";
import guided from "../../fixtures/runs/guided.json" with { type: "json" };
import type { AgentSnapshot } from "../../src/shared/types.js";
import type { AgentSource } from "./agent-source.js";
import { pipe } from "./pipe.js";

/** fal's guided plan, its approval worded with a price: the words the auto-reject looks for. */
function costShot(): AgentSnapshot {
  const s = structuredClone(guided.snapshots.at(-1)) as unknown as AgentSnapshot;
  s.fal.conversation_id = "c1";
  const ir = s.output.find((o) => o.type === "fal.input_request") as { prompt: string };
  ir.prompt = "This will cost about $0.40. Go ahead?";
  return s;
}

async function drain(guidedRun: boolean) {
  const answer = vi.fn(async () => {});
  const source = { answer, attach: async function* () {} } as unknown as AgentSource;
  async function* snaps() {
    yield costShot();
  }
  for await (const _ of pipe(source, snaps(), "c1", new AbortController().signal, {}, { guided: guidedRun })) void _;
  return answer;
}

describe("pipe and the cost cap", () => {
  test("a run not sent guided still has a priced plan turned down for the person", async () => {
    expect(await drain(false)).toHaveBeenCalledWith("resp_guided", expect.objectContaining({ answer: { kind: "approval", decision: "reject" } }), expect.any(String));
  });
  test("a guided run's shot waits for the person", async () => {
    expect(await drain(true)).not.toHaveBeenCalled();
  });
});
