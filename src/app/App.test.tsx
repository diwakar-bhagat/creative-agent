import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "./App";

afterEach(() => vi.unstubAllGlobals());

test("renders the composer placeholder", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ mode: "live" }), { status: 200 })));
  render(<App />);
  expect(await screen.findByPlaceholderText("Describe an image or video")).toBeInTheDocument();
});
