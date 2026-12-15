import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Thread as Bare } from "./Thread";
import { COPY, type ThreadItem } from "../shared/types";

const Thread = (p: Parameters<typeof Bare>[0]) => (
  <MemoryRouter>
    <Bare {...p} />
  </MemoryRouter>
);

const all: ThreadItem[] = [
  { kind: "user", id: "u", text: "a cup", attachments: [] },
  { kind: "activity", id: "a", label: "Planning", status: "done", durationMs: 4000, steps: ["Planning", "Choosing a model"] },
  { kind: "plan", id: "p", title: "Plan", steps: [{ text: "Write a shot" }, { text: "Render" }] },
  { kind: "text", id: "t", text: "I'll make it." },
  { kind: "operation", id: "o", name: "Video", model: "kling/v2", status: "in_progress", progress: { completed: 3, total: 5 } },
  { kind: "image", id: "i", artifactId: "art_i", url: "/i.jpg", mimeType: "image/jpeg", layoutId: "op_x" },
  { kind: "video", id: "v", artifactId: "art_v", url: "/v.mp4", mimeType: "video/mp4" },
  { kind: "notice", id: "n", tone: "error", text: COPY.failed, action: "retry" },
];

test("renders one component per kind", () => {
  const { container } = render(<Thread items={all} onUseInNext={() => {}} onAction={() => {}} />);
  for (const kind of ["user", "activity", "plan", "text", "operation", "image", "video", "notice"]) {
    expect(container.querySelectorAll(`[data-kind="${kind}"]`)).toHaveLength(1);
  }
  expect(screen.getByText("Planning · 4s")).toBeInTheDocument();
});

test("operation shows 60% for 3/5", () => {
  render(<Thread items={[all[4]]} onUseInNext={() => {}} onAction={() => {}} />);
  const bar = screen.getByRole("progressbar");
  expect(bar).toHaveAttribute("aria-valuenow", "60");
  expect(screen.getByText(/Video · kling\/v2/)).toBeInTheDocument();
});

test("operation without total is indeterminate", () => {
  const op: ThreadItem = { kind: "operation", id: "o2", name: "Image", status: "in_progress" };
  render(<Thread items={[op]} onUseInNext={() => {}} onAction={() => {}} />);
  expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
});

test("image onError shows expired notice", () => {
  render(<Thread items={[all[5]]} onUseInNext={() => {}} onAction={() => {}} />);
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByText(COPY.expired)).toBeInTheDocument();
  expect(screen.queryByRole("img")).toBeNull();
});

test("Use in next message calls back with artifact ref", () => {
  const onUse = vi.fn();
  render(<Thread items={[all[5]]} onUseInNext={onUse} onAction={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Use in next message" }));
  expect(onUse).toHaveBeenCalledWith({ kind: "artifact", artifactId: "art_i", url: "/i.jpg", mimeType: "image/jpeg" });
});

test("assistant text does not render raw HTML", () => {
  const evil: ThreadItem = { kind: "text", id: "x", text: '<img src=x onerror="alert(1)"> hello **there**\n\n- one\n- two\n\nSee [docs](https://fal.ai) or javascript:alert(1)' };
  const { container } = render(<Thread items={[evil]} onUseInNext={() => {}} onAction={() => {}} />);
  expect(container.querySelector("img")).toBeNull();
  expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  expect(container.querySelectorAll('[data-kind="text"] li')).toHaveLength(2);
  const link = screen.getByRole("link", { name: "docs" });
  expect(link).toHaveAttribute("href", "https://fal.ai");
  expect(link).toHaveAttribute("rel", "noreferrer noopener");
  expect(container.querySelectorAll("a")).toHaveLength(1);
});

test("notice action calls back", () => {
  const onAction = vi.fn();
  render(<Thread items={[all[7]]} onUseInNext={() => {}} onAction={onAction} />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(onAction).toHaveBeenCalledWith("retry");
});

test("results arriving during a live run build up", () => {
  const props = { onUseInNext: () => {}, onAction: () => {}, live: true };
  const { rerender, container } = render(<Bare items={[all[0]]} {...props} />, { wrapper: MemoryRouter });
  rerender(<Bare items={[all[0], all[5]]} {...props} />);
  expect(container.querySelector('figure[data-kind="image"]')).toHaveAttribute("data-build-up", "true");
});

test("loaded results do not build up", () => {
  const props = { onUseInNext: () => {}, onAction: () => {} };
  const live = render(<Bare items={[all[5]]} {...props} live />, { wrapper: MemoryRouter });
  expect(live.container.querySelector('figure[data-kind="image"]')).not.toHaveAttribute("data-build-up");
  live.unmount();
  const idle = render(<Bare items={[all[0]]} {...props} live={false} />, { wrapper: MemoryRouter });
  idle.rerender(<Bare items={[all[0], all[5]]} {...props} live={false} />);
  expect(idle.container.querySelector('figure[data-kind="image"]')).not.toHaveAttribute("data-build-up");
});

test("a very tall result keeps a frame wide enough for its actions", () => {
  const { container } = render(<Bare items={[all[5]]} onUseInNext={() => {}} onAction={() => {}} />, { wrapper: MemoryRouter });
  const fig = container.querySelector('figure[data-kind="image"]') as HTMLElement;
  expect(fig.style.minWidth).toBe("min(100%, 280px)");
});

test("a Pollo result shows its label and goes on as a plain link", () => {
  const onUseInNext = vi.fn();
  const item: ThreadItem = {
    kind: "image",
    id: "pollo:t1",
    artifactId: "pollo:t1",
    url: "https://cdn.example/x.png",
    mimeType: "image/png",
    label: "Pollo · Nano Banana 2",
    source: "pollo",
  };
  render(<MemoryRouter><Bare items={[item]} onUseInNext={onUseInNext} onAction={() => {}} /></MemoryRouter>);
  expect(screen.getByText("Pollo · Nano Banana 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use in next message" }));
  expect(onUseInNext).toHaveBeenCalledWith({ kind: "image", url: "https://cdn.example/x.png", mimeType: "image/png", name: "Pollo · Nano Banana 2" });
});
