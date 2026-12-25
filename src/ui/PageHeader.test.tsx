import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, test } from "vitest";
import { PageHeader } from "./PageHeader";

test("the header links to the code in a new tab", () => {
  render(
    <MemoryRouter>
      <PageHeader />
    </MemoryRouter>,
  );
  const link = screen.getByRole("link", { name: "View the code on GitHub" });
  expect(link).toHaveAttribute("href", "https://github.com/diwakar-bhagat/creative-agent");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
});
