import { renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useRanHere } from "./useRanHere";

test("stays true after the run ends, so results that arrive with the end still count", () => {
  const { result, rerender } = renderHook(({ id, running }) => useRanHere(id, running), { initialProps: { id: "c1", running: false } });
  expect(result.current).toBe(false);
  rerender({ id: "c1", running: true });
  rerender({ id: "c1", running: false });
  expect(result.current).toBe(true);
});

test("a new chat that gets its id mid-run keeps it; opening another chat resets it", () => {
  const { result, rerender } = renderHook(({ id, running }: { id?: string; running: boolean }) => useRanHere(id, running), {
    initialProps: { id: undefined as string | undefined, running: true },
  });
  rerender({ id: "c1", running: true });
  expect(result.current).toBe(true);
  rerender({ id: "c2", running: false });
  expect(result.current).toBe(false);
});
