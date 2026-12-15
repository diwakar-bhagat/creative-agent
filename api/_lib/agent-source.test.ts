// @vitest-environment node
import { afterEach, expect, test } from "vitest";
import { getAgentSource, setAgentSource } from "./agent-source.js";

afterEach(() => {
  delete process.env.VERCEL_ENV;
  delete process.env.FAL_MODE;
  setAgentSource(undefined);
});

test("mock mode runs on a deployment too, as a labelled demo (one function keeps its runs warm)", () => {
  process.env.FAL_MODE = "mock";
  process.env.VERCEL_ENV = "production";
  expect(getAgentSource().mode).toBe("mock");
});

test("mock mode runs locally", () => {
  process.env.FAL_MODE = "mock";
  expect(getAgentSource().mode).toBe("mock");
});
