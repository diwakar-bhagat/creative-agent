import { beforeEach, expect, test } from "vitest";
import { brandLine, forMessage, readBrand, saveBrand, withBrand } from "./brand";

beforeEach(() => localStorage.clear());

test("brandLine leaves out empty parts and caps at 300", () => {
  expect(brandLine({ name: "Acme", rules: ["white background", "no people"], avoid: ["neon"] })).toBe(
    "Brand: Acme. Keep: white background, no people. Avoid: neon.",
  );
  expect(brandLine({ name: "", rules: [], avoid: ["neon"] })).toBe("Avoid: neon.");
  expect(brandLine({ name: "  ", rules: [" ", ""], avoid: [] })).toBe("");
  expect(brandLine(null)).toBe("");
  expect(brandLine({ name: "A", rules: Array(9).fill("x".repeat(80)), avoid: [] }).length).toBeLessThanOrEqual(300);
});

test("only the first 5 rules count", () => {
  expect(brandLine({ name: "", rules: ["a", "b", "c", "d", "e", "f"], avoid: [] })).toBe("Keep: a, b, c, d, e.");
});

test("saveBrand and readBrand round-trip; null clears; bad JSON reads as null", () => {
  const k = { name: "Acme", rules: ["white background"], avoid: ["neon"] };
  saveBrand(k);
  expect(readBrand()).toEqual(k);
  saveBrand(null);
  expect(readBrand()).toBeNull();
  localStorage.setItem("ca_brand_v1", "{not json");
  expect(readBrand()).toBeNull();
  localStorage.setItem("ca_brand_v1", JSON.stringify({ name: 3 }));
  expect(readBrand()).toBeNull();
});

test("withBrand fits the limit", () => {
  expect(withBrand("a cup", "Avoid: neon.", 4000)).toBe("a cup\n\nAvoid: neon.");
  const long = withBrand("x".repeat(4000), "Avoid: neon.", 4000);
  expect(long).toHaveLength(4000);
  expect(long.endsWith("\n\nAvoid: neon.")).toBe(true);
  expect(withBrand("a cup", "", 4000)).toBe("a cup");
});

test("a Guided message gets the brand line; an Auto message does not", () => {
  const k = { name: "Acme", rules: [], avoid: ["neon"] };
  expect(forMessage("a cup", true, k)).toBe("a cup\n\nBrand: Acme. Avoid: neon.");
  expect(forMessage("a cup", false, k)).toBe("a cup");
  expect(forMessage("a cup", true, null)).toBe("a cup");
});
