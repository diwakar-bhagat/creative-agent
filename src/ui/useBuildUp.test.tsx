import { useRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const cancel = vi.fn();
const generate = vi.fn(() => ({ cancel }));
vi.mock("../vendor/ui-generation/ui-generation.js", () => ({ generate }));

beforeEach(() => {
  vi.resetModules(); // what a refresh does
  generate.mockClear();
  cancel.mockClear();
  vi.stubGlobal("navigator", { userAgent: "Chrome" });
  Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() }, configurable: true });
});
afterEach(() => vi.unstubAllGlobals());

async function box() {
  const { useBuildUp } = await import("./useBuildUp");
  return function Box() {
    const ref = useRef<HTMLDivElement>(null);
    useBuildUp(ref, true, { onceKey: "home" });
    return (
      <div ref={ref}>
        <textarea aria-label="Box" />
      </div>
    );
  };
}

test("plays on a page load, and again after a refresh", async () => {
  const A = await box();
  render(<A />).unmount();
  render(<A />).unmount();
  render(<A />);
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
  vi.resetModules();
  const B = await box();
  render(<B />);
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
});

test("coming back to the page without a refresh doesn't replay it", async () => {
  const A = await box();
  const first = render(<A />);
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
  first.unmount();
  render(<A />);
  await new Promise((r) => setTimeout(r, 30));
  expect(generate).toHaveBeenCalledTimes(1);
});

test("typing or clicking in the box finishes the drawing at once", async () => {
  const A = await box();
  render(<A />);
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
  fireEvent.keyDown(screen.getByLabelText("Box"), { key: "a" });
  expect(cancel).toHaveBeenCalledTimes(1);
});
