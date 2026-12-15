import { describe, expect, test } from "vitest";
import { modelsFor, priceShots, validShot, type PolloShot } from "./pollo-models.js";

const nano: PolloShot = { modelId: "nano-banana-2", prompt: "a red chair", aspect: "1:1" };
const seedance: PolloShot = { modelId: "seedance-2-0-fast", prompt: "a red chair turning", aspect: "16:9" };

describe("pollo models", () => {
  test("prices a card from the table", () => {
    expect(priceShots([nano, seedance])).toBe(0.2902);
    expect(priceShots([nano, nano])).toBe(0.134);
    expect(priceShots([])).toBe(0);
  });

  test("lists the models for a kind", () => {
    expect(modelsFor("video")).toEqual(["seedance-2-0-fast"]);
    expect(modelsFor("image")).toEqual(["nano-banana-2", "gpt-image-2"]);
  });

  test("accepts only shots the table can make", () => {
    expect(validShot({ modelId: "gpt-image-2", prompt: "a red chair", aspect: "3:2" })).toBe(true);
    expect(validShot({ modelId: "flux-pro", prompt: "a red chair", aspect: "1:1" })).toBe(false);
    expect(validShot({ modelId: "seedance-2-0-fast", prompt: "a red chair", aspect: "5:4" })).toBe(false);
    expect(validShot({ modelId: "nano-banana-2", prompt: "   ", aspect: "1:1" })).toBe(false);
    expect(validShot({ modelId: "nano-banana-2", prompt: "x".repeat(4001), aspect: "1:1" })).toBe(false);
    expect(validShot(null)).toBe(false);
    expect(validShot({ modelId: "toString", prompt: "a", aspect: "1:1" })).toBe(false);
  });
});
