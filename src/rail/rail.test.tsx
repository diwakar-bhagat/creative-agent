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
