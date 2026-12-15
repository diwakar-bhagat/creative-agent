import { render, screen } from "@testing-library/react";
import { test, expect } from "vitest";
import App from "./App";

test("renders the composer placeholder", () => {
  render(<App />);
  expect(screen.getByPlaceholderText("Describe an image or video")).toBeInTheDocument();
});
