import { expect, test, vi } from "vitest";
import { createLiveSource, trim } from "./live-source.js";

function fakeClient(cost: Record<string, unknown>) {
  const update = vi.fn(async () => ({}));
  const client = {
    preferences: { retrieve: vi.fn(async () => ({ cost })), update },
    stream: vi.fn(() => (async function* () {})()),
  };
  return { client, update };
}

test("before a run, the cap is $0.25 and fal only asks to approve past the cap", async () => {
  const { client, update } = fakeClient({ safetyCapUsd: 5, confirmImage: true, confirmVideo: true, confirmAudio: false, confirm3d: false });
  const src = createLiveSource(client as never);
  for await (const _ of src.run({ conversationId: "c", text: "x", attachments: [], signal: new AbortController().signal })) void _;
  expect(update).toHaveBeenCalledWith("cost", { safetyCapUsd: 0.25, confirmImage: false, confirmVideo: false, confirmAudio: false, confirm3d: false });
});

test("no preference write when the account is already set", async () => {
  const { client, update } = fakeClient({ safetyCapUsd: 0.25, confirmImage: false, confirmVideo: false, confirmAudio: false, confirm3d: false });
  const src = createLiveSource(client as never);
  for await (const _ of src.run({ conversationId: "c", text: "x", attachments: [], signal: new AbortController().signal })) void _;
  expect(update).not.toHaveBeenCalled();
});

const prefsOk = { safetyCapUsd: 0.25, confirmImage: false, confirmVideo: false, confirmAudio: false, confirm3d: false };

test("a guided run asks fal to stop for review; an auto run does not", async () => {
  const { client } = fakeClient(prefsOk);
  const src = createLiveSource(client as never);
  const sig = new AbortController().signal;
  for await (const _ of src.run({ conversationId: "c", text: "x", attachments: [], signal: sig, guided: true })) void _;
  for await (const _ of src.run({ conversationId: "c", text: "x", attachments: [], signal: sig })) void _;
  const [guidedReq] = client.stream.mock.calls[0] as unknown as [Record<string, unknown>];
  const [autoReq] = client.stream.mock.calls[1] as unknown as [Record<string, unknown>];
  expect(guidedReq.fal).toEqual({ generation_settings_overrides: { reviewBeforeGenerating: true } });
  expect(autoReq.fal).toBeUndefined();
});

test("trim keeps fal's cost estimate", () => {
  const snap = trim({
    id: "r",
    status: "in_progress",
    output: [],
    error: null,
    usage: { cost: { currency: "USD", estimated: 0.08, reserved: null, settled: null } },
    fal: { conversation_id: "c", phase: "waiting_for_input" },
  } as never);
  expect(snap.usage).toEqual({ cost: { estimated: 0.08 } });
  const none = trim({ id: "r", status: "in_progress", output: [], error: null, usage: null, fal: { conversation_id: "c", phase: "running" } } as never);
  expect(none.usage).toBeUndefined();
});
