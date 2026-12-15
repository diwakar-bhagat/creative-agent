/**
 * The read-only demo thread. Until a live run is recorded (plan Task 11), it is built
 * from the mock fixtures, and the page says so.
 */
import { flattenTurns, type Turn } from "../chat/useChat";
import { toThreadItems } from "../shared/snapshot";
import type { AgentSnapshot, ThreadItem } from "../shared/types";
import image from "../../fixtures/runs/image.json";
import video from "../../fixtures/runs/video.json";

const last = (f: { snapshots: unknown[] }) => f.snapshots[f.snapshots.length - 1] as AgentSnapshot;

const TURNS: Turn[] = [
  {
    key: "demo1",
    user: { kind: "user", id: "demo1:user", text: "A product photo of a ceramic coffee cup on a linen table, morning light", attachments: [] },
    items: toThreadItems(last(image)),
  },
  {
    key: "demo2",
    user: {
      kind: "user",
      id: "demo2:user",
      text: "Animate it with a slow camera push-in, 5 seconds",
      attachments: [{ kind: "artifact", artifactId: "art_1", url: "/fixtures/media/sample.jpg", mimeType: "image/jpeg" }],
    },
    items: toThreadItems(last(video)),
  },
];

export const DEMO_ITEMS: ThreadItem[] = flattenTurns(TURNS);

export const DEMO_IS_RECORDED_LIVE = false;
