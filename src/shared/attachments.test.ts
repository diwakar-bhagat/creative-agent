import { expect, test } from "vitest";
import { cleanAttachments } from "./attachments";
import { overLimit } from "./limits";

const image = { kind: "image", url: "https://v3b.fal.media/a.png", mimeType: "image/png", name: "a.png" };

test("keeps well-formed attachments, up to four", () => {
  expect(cleanAttachments([image, { kind: "artifact", artifactId: "x" }], false)).toEqual([image, { kind: "artifact", artifactId: "x" }]);
  expect(cleanAttachments(Array(9).fill(image), false)).toHaveLength(4);
});

test("drops anything that isn't an attachment, or points somewhere it shouldn't", () => {
  const bad = [null, 3, "x", {}, { kind: "image" }, { kind: "artifact" }, { ...image, url: "javascript:alert(1)" }, { ...image, url: "http://169.254.169.254/" }, { ...image, url: "file:///etc/passwd" }];
  for (const b of bad) expect(cleanAttachments([b], false)).toEqual([]);
  expect(cleanAttachments("nope", false)).toEqual([]);
});

test("a picture kept in the browser is only allowed on the demo site", () => {
  const kept = { ...image, url: "data:image/jpeg;base64,AAAA" };
  expect(cleanAttachments([kept], true)).toEqual([kept]);
  expect(cleanAttachments([kept], false)).toEqual([]);
});

test("a size that isn't a number is over the limit", () => {
  expect(overLimit("image/png", Number("abc"))).toBe(20);
  expect(overLimit("image/png", -1)).toBe(20);
  expect(overLimit("image/png", 1000)).toBeNull();
});
