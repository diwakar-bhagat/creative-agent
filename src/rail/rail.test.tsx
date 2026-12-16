import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, test } from "vitest";
import type { ChatMeta } from "../chat/history";
import { HistoryRail } from "./HistoryRail";

const seed = (chats: Partial<ChatMeta>[]) =>
  localStorage.setItem("ca_chats_v1", JSON.stringify(chats.map((c, i) => ({ id: `c${i}`, token: "t", title: "Chat", updatedAt: Date.now() - i, ...c }))));
const show = () => render(<HistoryRail />, { wrapper: MemoryRouter });

beforeEach(() => localStorage.clear());

test("row shows title, summary and cost", () => {
  seed([{ title: "Rain on a tram window", summary: "1 video", spentUsd: 0.12 }]);
  show();
  expect(screen.getByText("Rain on a tram window")).toBeInTheDocument();
  expect(screen.getByText("1 video")).toBeInTheDocument();
  expect(screen.getByText("$0.12")).toBeInTheDocument();
});

test("older rows without cost still render", () => {
  seed([{ title: "Old chat" }]);
  show();
  expect(screen.getByText("Old chat")).toBeInTheDocument();
  expect(screen.queryByText(/\$/)).toBeNull();
});

test("cost formats to two decimals", () => {
  seed([{ title: "Tiny", spentUsd: 0.004 }, { title: "Big", spentUsd: 12.5 }]);
  show();
  expect(screen.getByText("$0.00")).toBeInTheDocument();
  expect(screen.getByText("$12.50")).toBeInTheDocument();
});

test("large costs get a thousands separator", () => {
  seed([{ title: "Long project", spentUsd: 1234.5 }]);
  show();
  expect(screen.getByText("$1,234.50")).toBeInTheDocument();
});

test("footer no longer shows spent this chat", () => {
  seed([{ title: "A", spentUsd: 1 }]);
  show();
  expect(screen.queryByText(/spent this chat/)).toBeNull();
});

test("a row is read once: the link's name is its text, with no tooltip repeating it", () => {
  seed([{ title: "Product photo of a ceramic cup", summary: "2 images", spentUsd: 0.5 }]);
  show();
  const link = screen.getByRole("link", { name: /Product photo of a ceramic cup/ });
  expect(link).not.toHaveAttribute("title");
  expect(screen.getByText("Product photo of a ceramic cup")).toHaveAttribute("title", "Product photo of a ceramic cup");
});

test("Brand kit opens a panel that saves name, rules and avoid words", async () => {
  const user = (await import("@testing-library/user-event")).default;
  const { readBrand } = await import("../chat/brand");
  show();
  await user.click(screen.getByRole("button", { name: "Brand kit" }));
  await user.type(screen.getByRole("textbox", { name: "Brand name" }), "Acme");
  await user.type(screen.getByRole("textbox", { name: "Keep (one per line)" }), "white background{enter}no people");
  await user.type(screen.getByRole("textbox", { name: "Avoid (comma-separated)" }), "neon, glitter");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(readBrand()).toEqual({ name: "Acme", rules: ["white background", "no people"], avoid: ["neon", "glitter"] });
  expect(screen.getByRole("button", { name: "Brand kit · Acme" })).toBeInTheDocument();
});

test("Clear removes the brand kit", async () => {
  const user = (await import("@testing-library/user-event")).default;
  const { readBrand, saveBrand } = await import("../chat/brand");
  saveBrand({ name: "Acme", rules: [], avoid: [] });
  show();
  await user.click(screen.getByRole("button", { name: "Brand kit · Acme" }));
  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(readBrand()).toBeNull();
});
