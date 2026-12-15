/**
 * The read-only demo thread. Until a live run is recorded (plan Task 11), it is built
 * from the mock fixtures, and the page says so.
 */
import { toThreadItems } from "../shared/snapshot";
import type { AgentSnapshot, ThreadItem } from "../shared/types";
import image from "../../fixtures/runs/image.json";
import video from "../../fixtures/runs/video.json";

const last = (f: { snapshots: unknown[] }) => f.snapshots[f.snapshots.length - 1] as AgentSnapshot;

export const DEMO_ITEMS: ThreadItem[] = [
  { kind: "user", id: "demo:u1", text: "A product photo of a ceramic coffee cup on a linen table, morning light", attachments: [] },
  ...toThreadItems(last(image)),
  {
    kind: "user",
    id: "demo:u2",
    text: "Animate it with a slow camera push-in, 5 seconds",
    attachments: [{ kind: "artifact", artifactId: "art_1", url: "/fixtures/media/sample.jpg", mimeType: "image/jpeg" }],
  },
  ...toThreadItems(last(video)),
];

export const DEMO_IS_RECORDED_LIVE = false;
