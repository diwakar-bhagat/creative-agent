import { expect, test } from "vitest";
import type { ThreadItem } from "../shared/types";
import { summarize } from "./summary";

const img = (id = "i"): ThreadItem => ({ kind: "image", id, artifactId: `a_${id}`, url: "/i.jpg", mimeType: "image/jpeg" });
const vid = (id = "v"): ThreadItem => ({ kind: "video", id, artifactId: `a_${id}`, url: "/v.mp4", mimeType: "video/mp4" });

test("summarize says what a chat made", () => {
  expect(summarize([])).toBeUndefined();
  expect(summarize([{ kind: "text", id: "t", text: "hi" }])).toBeUndefined();
  expect(summarize([img()])).toBe("1 image");
  expect(summarize([img("a"), img("b")])).toBe("2 images");
  expect(summarize([vid()])).toBe("1 video");
  expect(summarize([img("a"), img("b"), vid()])).toBe("2 images · 1 video");
});
