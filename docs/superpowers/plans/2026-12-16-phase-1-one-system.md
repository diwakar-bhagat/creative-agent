# Phase 1: One System on Every Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page (invite, demo, chat, errors, toasts) shares one type scale, one header, one box finish and one "being made" signal, and the history rail shows Benji-style rows with each chat's cost.

**Architecture:** Type tokens and utility classes live in `src/index.css`; pages use the classes instead of their own pixel sizes. Chat metadata in `localStorage` (`src/chat/history.ts`) gains a cost and a short summary, written by `useChat` and read by the rail. The UI generation runtime already vendored in `src/vendor/ui-generation` gets one shared hook for both the hero box and live results.

**Tech Stack:** Vite + React 18 + TypeScript, Tailwind v4, vitest + testing-library, `@fontsource-variable/inter`, `@fontsource-variable/roboto-mono` (new).

**Spec:** `docs/superpowers/specs/2026-12-16-product-direction-design.md` (Phase 1 section).

## Global Constraints

- Fonts: Inter Variable for text and headings, Roboto Mono Variable for labels, times and money. Both self-hosted from npm (OFL). No Saans.
- No orange, no new hues: the greys and `--danger` in `src/index.css` only.
- Motion: transitions.dev snippets verbatim; UI feedback under 300ms; no `transition: all`; every animation keeps its reduced-motion handling.
- A build-up plays only for a result that arrives during a live run, never for one loaded from history or the demo.
- Tap targets at least 44px on phones; nothing scrolls sideways at 320px.
- Copy in plain words, no placeholder text. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Test command for every task: `npx vitest run` (expected: all pass) and `npx tsc -p .` (exit 0).

## Review Focus

1. A chat whose run is recovered after reload (status running, older results loaded at once): older results must not all build up together. Pinned by the Task 3 test "loaded results do not build up".
2. Chat metadata written from older versions (no `spentUsd`, no `summary`): the rail must still render the row, with no cost and no description. Pinned in Task 2.
3. Costs under a cent and over $10: the rail shows `$0.00`-style two decimals, right-aligned, never wrapping the title. Pinned in Task 2.
4. A very long chat title next to a cost: title truncates, cost stays whole. Pinned in Task 2.
5. localStorage blocked: writing cost and summary fails silently and the chat still works. Covered by `upsertChat`'s existing try/catch; Task 2 adds no new write path.

---

### Task 1: Type scale and mono font

**Files:**
- Modify: `package.json`, `src/index.css`
- Modify: `src/app/ChatScreen.tsx`, `src/app/InviteGate.tsx`, `src/demo/DemoChat.tsx`, `src/rail/HistoryRail.tsx`, `src/composer/StarterPrompts.tsx`, `src/thread/ActivityLine.tsx`, `src/thread/OperationCard.tsx`, `src/thread/PlanCard.tsx`

**Interfaces:**
- Produces: CSS classes `.type-display`, `.type-title`, `.type-body`, `.type-label` used by every later task.

- [ ] **Step 1: Install the mono font**

Run: `npm i @fontsource-variable/roboto-mono`
Expected: added to `dependencies`.

- [ ] **Step 2: Define the scale in `src/index.css`**

`@import "@fontsource-variable/roboto-mono";`, `--font-mono: "Roboto Mono Variable", ui-monospace, …` in `@theme`, and four classes:
- `.type-display`: 46px / 1.1, weight 500, letter-spacing -0.02em; 34px under 640px.
- `.type-title`: 20px / 1.25, weight 500, letter-spacing -0.01em.
- `.type-body`: 15px / 1.6 (the body default).
- `.type-label`: mono, 12px / 1.4, `font-variant-numeric: tabular-nums`, colour `--muted`.

- [ ] **Step 3: Replace per-page sizes with the classes**

The hero h1 (`EmptyHeading`) and the invite h1 take `.type-display`; every `font-mono text-[12px]`/`text-[13px] text-muted` label takes `.type-label`. Grep check:

Run: `grep -rn "font-mono text-\[1[23]px\]" src --include=*.tsx | grep -v test`
Expected: no output.

- [ ] **Step 4: Verify and commit**

Run: `npx tsc -p . && npx vitest run`
Expected: exit 0, all tests pass.

```bash
git add package.json package-lock.json src
git commit -m "One type scale: Inter and Roboto Mono on every page"
```

### Task 2: Benji-style rail rows (name, what it made, cost)

**Files:**
- Modify: `src/chat/history.ts`, `src/chat/useChat.ts`, `src/rail/HistoryRail.tsx`, `src/app/ChatScreen.tsx` (stops passing `spentUsd`)
- Create: `src/chat/summary.ts`
- Test: `src/chat/summary.test.ts`, `src/rail/rail.test.tsx`, `src/chat/useChat.test.tsx`

**Interfaces:**
- Consumes: `ThreadItem` from `src/shared/types.ts`, `flattenTurns` from `useChat.ts`.
- Produces: `ChatMeta` gains `spentUsd?: number; summary?: string`. `summarize(items: ThreadItem[]): string | undefined` in `src/chat/summary.ts`.

- [ ] **Step 1: Write the failing tests**

`src/chat/summary.test.ts`:
```ts
expect(summarize([])).toBeUndefined();
expect(summarize([img()])).toBe("1 image");
expect(summarize([img(), img()])).toBe("2 images");
expect(summarize([vid()])).toBe("1 video");
expect(summarize([img(), img(), vid()])).toBe("2 images · 1 video");
```
(`img()`/`vid()` build `{ kind: "image" | "video", … }` items as in `thread.test.tsx`.)

`src/rail/rail.test.tsx` (seed `localStorage` key `ca_chats_v1`):
- `"row shows title, summary and cost"`: a chat `{ title: "Rain on a tram window", summary: "1 video", spentUsd: 0.12 }` renders `"Rain on a tram window"`, `"1 video"` and `"$0.12"`.
- `"older rows without cost still render"`: a chat with neither field renders its title and no `$`.
- `"cost formats to two decimals"`: `spentUsd: 0.004` shows `"$0.00"`, `spentUsd: 12.5` shows `"$12.50"`.
- `"footer no longer shows spent this chat"`: `queryByText(/spent this chat/)` is null.

`src/chat/useChat.test.tsx`, in the existing finished-run test: after the run ends, `getChat(id)?.spentUsd` equals the stream's spent value and `getChat(id)?.summary` equals `"1 image"` (or the fixture's result).

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/chat/summary.test.ts src/rail/rail.test.tsx src/chat/useChat.test.tsx`
Expected: FAIL (`summarize` not found; no cost in the row; no `spentUsd` stored).

- [ ] **Step 3: Implement**

- `summarize` counts `image` and `video` items; plural with "s"; joins with `" · "`.
- `useChat`: an effect on `[state.spentUsd, items]` that calls `patchChat(id, { spentUsd, summary })` only when either differs from `getChat(id)` (no write per snapshot otherwise).
- `HistoryRail` row: two lines on the left (title truncating, summary in `.type-label`), cost on the right in `.type-label` with `shrink-0`; the running dot stays. Remove the footer's "spent this chat" line and the `spentUsd` prop.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/chat src/rail
git commit -m "Rail rows: name, what it made, and its cost"
```

### Task 3: One "being made" signal for live results

**Files:**
- Modify: `src/ui/useBuildUp.ts`, `src/app/ChatScreen.tsx`, `src/thread/Thread.tsx`, `src/thread/MediaResult.tsx`
- Test: `src/thread/thread.test.tsx`

**Interfaces:**
- Produces: `useBuildUp(ref, play: boolean, opts?: { variant?: "generation" | "image"; onceKey?: string })`. With `onceKey` it plays once per tab (today's hero behaviour, key `"built-up"`); without it, every time `play` is true on mount.
- `Thread` gains `live?: boolean` (true while `chat.status === "running"`); `MediaResult` gains `buildUp?: boolean`.

- [ ] **Step 1: Write the failing tests** in `thread.test.tsx`

- `"results arriving during a live run build up"`: render `Thread` with `live` and no media, rerender with one image item; the figure has `data-build-up="true"`.
- `"loaded results do not build up"`: render `Thread` with `live` and the image item already present on first render; `data-build-up` is absent. Same with `live={false}`.

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/thread/thread.test.tsx`
Expected: FAIL (no `data-build-up` attribute).

- [ ] **Step 3: Implement**

- `Thread` keeps a ref of item ids present on first render; a media item gets `buildUp` when it was not in that set and `live` is true at its first render.
- `MediaResult` with `buildUp` sets `data-build-up="true"` and calls `useBuildUp(frameRef, true, { variant: "image" })` on the image once it has loaded (after `img.decode()`); videos keep the skeleton reveal. Without `buildUp`, today's skeleton reveal only.
- `ChatScreen` passes `live={chat.status === "running"}`; the hero keeps `useBuildUp(composerBox, empty, { variant: "generation", onceKey: "built-up" })`. The demo passes nothing.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/ui src/app src/thread
git commit -m "Live results build up; loaded ones do not"
```

### Task 4: Invite and demo share the chat's shell

**Files:**
- Create: `src/ui/PageHeader.tsx`
- Modify: `src/app/InviteGate.tsx`, `src/demo/DemoChat.tsx`, `src/rail/HistoryRail.tsx`
- Test: `src/app/routes.test.tsx`

**Interfaces:**
- Produces: `PageHeader({ action?: ReactNode })`: the wordmark "Creative agent" (Inter 500, no logo square) and an optional right-side link, used by the rail top, the invite page and the demo page.

- [ ] **Step 1: Write the failing test** in `routes.test.tsx`

`"invite and demo show the same header"`: at `/invite` and at `/demo`, `getByRole("banner")` contains `"Creative agent"`; the demo's banner also has the link `"I have an invite code"`.

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run src/app/routes.test.tsx`
Expected: FAIL (no banner on the invite page).

- [ ] **Step 3: Implement**

- `PageHeader` renders `<header>` with the wordmark and `action`.
- Invite page: `PageHeader` with the "See a demo chat" link as its action; the centred block uses `.type-display` and the hero's line; the code field takes the `composer-card` finish (20px corners, hairline ring) with the Continue button inside its row, like the composer's send button.
- Demo page: `PageHeader`; the "recorded example" line in `.type-label`; same 720px column as the chat.
- Rail top uses `PageHeader`.

- [ ] **Step 4: Run the tests and commit**

Run: `npx tsc -p . && npx vitest run`
Expected: exit 0, all pass.

```bash
git add src/ui src/app src/demo src/rail
git commit -m "Invite and demo share the chat's header and box"
```

### Task 5: Break, review and look

**Files:** whatever the passes find.

- [ ] **Step 1:** Run the `break-ui` skill on the rail rows (long title, huge cost, 0 chats, 100 chats) and the invite page; fix every break.
- [ ] **Step 2:** Run the `interface-review` skill on the chat, invite and demo pages; fix the largest fault first.
- [ ] **Step 3:** In the browser at 1440×900 and 375×812, dark and light: the hero build-up, a live run (beam, orb, shimmer, result build-up), a reload (no build-up), the invite page, the demo. Screenshot each and read it.
- [ ] **Step 4:** `npx tsc -p . && npx vitest run && npx vite build`, expected exit 0; commit fixes; push `creative-agent` and `main`.
- [ ] **Step 5:** Ask the user to run `/review-animations` (user-invocable only).
