import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { expect, test, vi } from "vitest";
import { Composer, type ComposerHandle } from "./Composer";
import { StarterPrompts, STARTERS } from "./StarterPrompts";

const ctx = async () => ({ chat: "c1", token: "t1" });

function setup(over: Partial<Parameters<typeof Composer>[0]> = {}) {
  const onSend = vi.fn();
  const ref = createRef<ComposerHandle>();
  render(<Composer ref={ref} status="idle" onSend={onSend} onStop={() => {}} uploadContext={ctx} {...over} />);
  return { onSend, ref, box: screen.getByPlaceholderText("Describe an image or video") as HTMLTextAreaElement };
}

test("Enter sends, Shift+Enter adds newline", async () => {
  const { onSend, box } = setup();
  await userEvent.type(box, "line one{Shift>}{Enter}{/Shift}line two");
  expect(box.value).toBe("line one\nline two");
  expect(onSend).not.toHaveBeenCalled();
  await userEvent.type(box, "{Enter}");
  expect(onSend).toHaveBeenCalledWith("line one\nline two", [], "guided");
  expect(box.value).toBe("");
});

test("send disabled during upload", async () => {
  const upload = vi.fn(() => new Promise<never>(() => {}));
  const { onSend, box } = setup({ upload });
  await userEvent.type(box, "make it a watercolour");
  const input = screen.getByLabelText("Attach an image or video") as HTMLInputElement;
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File(["x"], "me.png", { type: "image/png" })] } });
  });
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  await userEvent.type(box, "{Enter}");
  expect(onSend).not.toHaveBeenCalled();
  expect(upload).toHaveBeenCalledTimes(1);
});

test("too-large chip shows \"Videos up to 100 MB\"", async () => {
  const upload = vi.fn();
  setup({ upload });
  const big = new File(["x"], "clip.mp4", { type: "video/mp4" });
  Object.defineProperty(big, "size", { value: 101 * 1024 * 1024 });
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Attach an image or video"), { target: { files: [big] } });
  });
  expect(screen.getByText("Videos up to 100 MB")).toBeInTheDocument();
  expect(upload).not.toHaveBeenCalled();
});

test("Send becomes Stop while running", async () => {
  const onStop = vi.fn();
  setup({ status: "running", onStop });
  expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(onStop).toHaveBeenCalled();
});

test("an artifact added for the next message is sent with it", async () => {
  const { onSend, ref, box } = setup();
  act(() => ref.current!.addArtifact({ kind: "artifact", artifactId: "art_1", url: "/i.jpg", mimeType: "image/jpeg" }));
  await userEvent.type(box, "animate it{Enter}");
  expect(onSend).toHaveBeenCalledWith("animate it", [{ kind: "artifact", artifactId: "art_1", url: "/i.jpg", mimeType: "image/jpeg" }], "guided");
});

test("a pasted media URL becomes a chip", async () => {
  const { onSend, box } = setup();
  box.focus();
  fireEvent.paste(box, { clipboardData: { files: [], getData: () => "https://example.com/cat.jpg" } });
  expect(screen.getByText("cat.jpg")).toBeInTheDocument();
  await userEvent.type(box, "make it blue{Enter}");
  expect(onSend).toHaveBeenCalledWith("make it blue", [{ kind: "image", url: "https://example.com/cat.jpg", mimeType: "image/jpeg", name: "cat.jpg" }], "guided");
});

test("starter prompt fills without sending", async () => {
  const onPick = vi.fn();
  render(<StarterPrompts onPick={onPick} />);
  expect(STARTERS.map((s) => s.text)).toEqual([
    "A product photo of a ceramic coffee cup on a linen table, morning light",
    "A 5-second video of rain running down a tram window at night",
    "Turn my photo into a watercolour painting",
    "Animate my photo with a slow camera push-in",
  ]);
  await userEvent.click(screen.getByRole("button", { name: /rain running down/ }));
  expect(onPick).toHaveBeenCalledWith(STARTERS[1]);
  const { onSend, ref, box } = setup();
  act(() => ref.current!.fill(STARTERS[0].text));
  expect(box.value).toBe(STARTERS[0].text);
  expect(onSend).not.toHaveBeenCalled();
});

test("Auto or Guided: Guided by default, kept across a remount, sent with the message", async () => {
  localStorage.removeItem("ca_mode_v1");
  const first = setup();
  const group = screen.getByRole("radiogroup", { name: "Run mode" });
  expect(group).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Guided" })).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("radio", { name: "Auto" }));
  expect(screen.getByRole("radio", { name: "Auto" })).toHaveAttribute("aria-checked", "true");
  await userEvent.type(first.box, "a cup{Enter}");
  expect(first.onSend).toHaveBeenCalledWith("a cup", [], "auto");
  cleanup();
  setup();
  expect(screen.getByRole("radio", { name: "Auto" })).toHaveAttribute("aria-checked", "true");
  screen.getByRole("radio", { name: "Auto" }).focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("radio", { name: "Guided" })).toHaveAttribute("aria-checked", "true");
  localStorage.removeItem("ca_mode_v1");
});
