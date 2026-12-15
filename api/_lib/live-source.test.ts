import { expect, test, vi } from "vitest";
import { createLiveSource } from "./live-source";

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
