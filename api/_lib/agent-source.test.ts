// @vitest-environment node
import { afterEach, expect, test } from "vitest";
import { getAgentSource, setAgentSource } from "./agent-source.js";

afterEach(() => {
  delete process.env.VERCEL_ENV;
  delete process.env.FAL_MODE;
  setAgentSource(undefined);
});

test("mock mode refuses to run on a deployment: its state lives in one process", () => {
  process.env.FAL_MODE = "mock";
  process.env.VERCEL_ENV = "preview";
  expect(() => getAgentSource()).toThrow(/local only/);
});

test("mock mode runs locally", () => {
  process.env.FAL_MODE = "mock";
  expect(getAgentSource().mode).toBe("mock");
});
