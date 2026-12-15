# Creative Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A chat web app where a person describes an image or video and a fal Agent makes it. It shows live progress,
questions, results, attachments and per-browser history. It is deployed on Vercel behind an invite code, and a mock
mode lets it be built without fal credit.

**Architecture:**
- A Vite + React SPA talks to Vercel Node functions in `api/`.
- The functions hold `FAL_KEY` and call `@fal-ai/client`'s `.agent`, or a mock replay source with the same interface.
- Snapshots stream to the browser as SSE.
- One pure mapper (`src/shared/snapshot.ts`) turns fal's response snapshot into the UI's `ThreadItem[]`.

**Tech Stack:**
- Node 22.22+ and TypeScript 5.
- Vite 5, React 18, Tailwind CSS v4 (`@tailwindcss/vite`), framer-motion, react-router-dom 6, Radix Dialog.
- Vitest + @testing-library/react.
- `@fal-ai/client@1.11.0-alpha.4`.
- Vercel (Web-signature functions: `export async function POST(req: Request): Promise<Response>`).

**Spec:** `docs/superpowers/specs/2026-12-15-creative-agent-design.md`. Read it before any task.

## Global Constraints

**Runtime and stack**
- Node **≥ 22.22** locally and on Vercel. The local machine has 22.18, so upgrade first (`nvm install 22`). Set
  `"engines": { "node": ">=22.22" }`.
- Pin `@fal-ai/client` at exactly `1.11.0-alpha.4`.
- No database and no global state library.

**fal key and modes**
- `FAL_KEY` is read only under `api/`. No file under `src/` may reference it.
- Environment variables: `FAL_KEY`, `INVITE_CODES` (comma-separated), `SESSION_SECRET` (≥32 bytes), `FAL_MODE`
  (`live` default | `mock`).

**Snapshots and streams**
- Snapshots **replace** state and are never appended.
- A stream ends at `fal.phase === "waiting_for_input"` or `"finished"`.
- `safetyCapUsd: 0.25` on every run.

**Session limits** (per signed session cookie)
- 1 running response at a time.
- 5 runs (`POST …/messages`) a day. The spec says "5 generations a day per invite code". Counting runs per session
  is the builder's call, recorded in the README: a cookie is written before streaming starts, so completed
  operations can't be counted.

**Uploads and history**
- Uploads: images ≤ 20 MB, videos ≤ 100 MB. File bytes never pass through a function.
- History lives in `localStorage` only. fal's `conversations.list` is never called.

**Copy**
- The UI copy is exactly what the spec says where it quotes it: "Describe an image or video",
  "Use in next message", "Stop", "Invite code", "See a demo chat".
  - Cost line: "That would cost over $0.25, the demo limit. Asking for a cheaper version."
  - Out-of-credit line: "fal is out of credit for this demo. Try the demo chat, or ask Diwakar for a fresh code."
- No sparkle icons, gradients, decorative emoji or "magic" wording.

**Design tokens** (from the Portfolio DESIGN.md)
- Colours: `--bg` `#F6F6EF`/`#0C0D0E`, `--fg` `#1A1A17`/`#E6E6E1`, `--muted` `#6B6B63`/`#8C8C86`,
  `--rule` `#DCDCD2`/`#24262A`, `--accent` `#C2410C`/`#F28C4B`.
- Type: system sans at 15 px / 1.6 for messages, system mono at 13 px for metadata.
- Cards: 10 px radius, hairline border, no shadow. Media up to 640 px wide.

**Motion**
- UI feedback ≤ 300 ms, ease-out entrances, no `transition: all`, and `prefers-reduced-motion` makes motion instant.
- Every tap target is ≥ 44 px on phones.

**Commits**
- End every commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

These failure modes are covered by the tests named after each one.

1. **A refresh or a dropped connection during a long video.** The running response re-attaches and the progress card
   continues. It never starts a second paid run (Task 7: `reattaches with stored responseId, never re-POSTs`).
2. **An expired or wrong chat token, or another browser's chat id.** The server answers 404, not someone else's thread
   (Task 3: `rejects token for another owner`, Task 5: `GET chat with foreign token → 404`).
3. **An over-cap approval.** It is auto-rejected on the server and the user never sees Approve (Task 5:
   `auto-rejects cost approval and emits notice`).
4. **Double-clicking Send or Answer.** One run, and one answer with a stable idempotency key (Task 7: `send while
   running is ignored`, Task 9: `answer submits once`).
5. **An expired artifact URL or a failed media load.** The card shows "This file has expired. Ask for it again." and
   never a broken image icon (Task 8: `image onError shows expired notice`).

---

### Task 1: Scaffold, tokens and tooling

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `vercel.json`, `index.html`, `src/main.tsx`,
  `src/app/App.tsx`, `src/index.css`, `vitest.config.ts`, `src/test/setup.ts`, `src/app/App.test.tsx`
- Existing: `.gitignore`, `.env.example`, `.env.local` (holds the real key, git-ignored; never commit it)

**Interfaces:**
- Produces: the CSS variables from Global Constraints in `src/index.css` (`@import "tailwindcss"; @theme { … }`),
  plus the npm scripts `dev` (`vercel dev`), `test` (`vitest run`) and `build` (`tsc -b && vite build`).

- [ ] **Step 1:** Run `git init` and `npm create vite@latest . -- --template react-ts` (keep the existing files). Add
  the dependencies listed in the Tech Stack. Add `vercel` as a dev dependency.
- [ ] **Step 2: Write the failing test** `App.test.tsx`: `renders the composer placeholder` →
  `expect(screen.getByPlaceholderText("Describe an image or video")).toBeInTheDocument()`.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL.
- [ ] **Step 4:** Make `App` render a bare `<textarea placeholder="Describe an image or video">`. Put the tokens in
  `index.css` with a `prefers-color-scheme: dark` block. Set `vercel.json` to
  `{ "rewrites": [{ "source": "/((?!api/).*)", "destination": "/index.html" }] }`.
- [ ] **Step 5:** Run `npm test` (PASS) and `npm run build` (exit 0).
- [ ] **Step 6: Commit** with the message `scaffold vite react app with tokens`.

### Task 2: Shared types, fixtures and the snapshot mapper

**Files:**
- Create: `src/shared/types.ts`, `src/shared/snapshot.ts`, `src/shared/snapshot.test.ts`,
  `fixtures/runs/{image,video,question,cost-approval,failed,out-of-credit,dropped}.json`
- Create: `fixtures/media/sample.jpg`, `fixtures/media/sample.mp4`. These are files Diwakar owns. Ask him for them if
  they are missing, and use a solid-colour JPG and a 2 s ffmpeg test pattern until then.

**Interfaces:**
- Produces, in `types.ts`:
  - `AgentSnapshot`: a structural copy of the fal `AgentResponseView` fields the spec lists (`id`, `status`,
    `output`, `artifacts`, `pending_inputs`, `error`, and `fal.{conversation_id, phase, activities}`). Copy the field
    names from `node_modules/@fal-ai/client`'s agent `.d.ts`, not from memory.
  - `ThreadItem` (a discriminated union on `kind`):
    `user {id,text,attachments}`, `text {id,text}`,
    `activity {id,label,status,durationMs?,steps:string[]}`, `plan {id,steps:{text,status}[]}`,
    `operation {id,name,model?,status,progress?:{completed,total?,message?},error?}`,
    `image {id,artifactId,url,mimeType,expiresAt?}`, `video {…same}`,
    `question {id,responseId,inputRequestId,questions:AgentQuestion[],state}`,
    `approval {id,responseId,inputRequestId,summary,state}`,
    `notice {id,tone:"info"|"error",text,action?:"retry"|"demo"|"new-chat"}`.
  - `StreamEvent`: `{type:"snapshot",responseId,items:ThreadItem[],phase,status}` |
    `{type:"detached",responseId}` | `{type:"error",code,message}`.
  - `AttachmentRef`: `{kind:"image"|"file",url,mimeType}` | `{kind:"artifact",artifactId}`.
- Produces, in `snapshot.ts`: `toThreadItems(s: AgentSnapshot): ThreadItem[]` and
  `isCostApproval(input: AgentPendingInput): boolean`.

- [ ] **Step 1: Hand-write the seven fixtures.** Each is `{ "delayMs": number, "snapshots": AgentSnapshot[] }`, using
  the SDK's types. In `cost-approval`, the approval's text says "estimated cost $0.80". `out-of-credit` ends
  `status:"failed"` with `error.code` set to whatever the SDK types list for billing. If none is listed, use
  `"insufficient_credit"` and mark it `// verify on first live run`.
- [ ] **Step 2: Write the failing tests:**
  - `maps image artifact to image item`: url and mimeType come from `files[0]`.
  - `maps operation progress`: `completed: 3, total: 5`.
  - `question keeps allow_text and multiple`.
  - `activity collapses reasoning into one line`.
  - `failed status yields error notice`.
  - `out-of-credit yields the exact out-of-credit line with action "demo"`.
  - `isCostApproval true for cost-approval fixture, false for a plain approval`.
  - `output order is preserved`.
- [ ] **Step 3:** Run `npx vitest run src/shared`. Expected: FAIL.
- [ ] **Step 4:** Implement `toThreadItems` as one pass over `output[]` and `isCostApproval`.
  - Merge `fal.activities` into a leading `activity` item per response.
  - Turn `pending_inputs` into question or approval items.
  - `isCostApproval` returns true when the approval's text or target mentions a cost or `$`. Keep this isolated so
    the first live run can correct it.
- [ ] **Step 5:** Run the tests. Expected: PASS.
- [ ] **Step 6: Commit** with the message `add thread types, fixtures and snapshot mapper`.

### Task 3: Server auth — session cookie, chat tokens, rate guard

**Files:**
- Create: `api/_lib/auth.ts`, `api/_lib/auth.test.ts`

**Interfaces:**
- Produces:
  - `type Session = { ownerId: string; day: string; runs: number }`
  - `signSession(s: Session): string` and `readSession(req: Request): Session | null`. The cookie is `ca_session`,
    httpOnly, `SameSite=Lax`, Secure in production, signed with HMAC-SHA256 using `SESSION_SECRET`.
  - `sessionCookie(s: Session): string` returns a `Set-Cookie` value.
  - `chatToken(ownerId: string, conversationId: string): string` and
    `verifyChatToken(ownerId, conversationId, token): boolean`, compared in constant time.
  - `takeRun(s: Session, today: string): { ok: true; next: Session } | { ok: false; reason: "daily-limit" }`. It
    resets `runs` when `day` changes, and the limit is 5.
  - `checkInvite(code: string): boolean`. It trims input, ignores case and reads `INVITE_CODES`.
  - `requireSession(req): Session | Response` returns a 401 JSON `{code:"no-session"}` when absent.

- [ ] **Step 1: Write the failing tests:**
  - `round-trips a session`.
  - `tampered cookie reads as null`.
  - `rejects token for another owner`.
  - `takeRun allows 5 then daily-limit`.
  - `takeRun resets on a new day`.
  - `checkInvite ignores case and spaces, rejects empty INVITE_CODES`.
- [ ] **Step 2:** Run the tests and verify they fail. **Step 3:** Implement with `node:crypto`. **Step 4:** Run the
  tests: PASS. **Step 5: Commit** with the message `add session, chat token and rate guard`.

### Task 4: Agent source — live and mock behind one interface

**Files:**
- Create: `api/_lib/agent-source.ts`, `api/_lib/mock-source.ts`, `api/_lib/mock-source.test.ts`,
  `scripts/check-key.ts`

**Interfaces:**
- Consumes: `AgentSnapshot`, `AttachmentRef` (Task 2).
- Produces `interface AgentSource` with:
  - `createConversation(title: string): Promise<{ id: string }>`
  - `run(args: { conversationId: string; text: string; attachments: AttachmentRef[]; signal: AbortSignal }): AsyncIterable<AgentSnapshot>`.
    It passes `safetyCapUsd: 0.25`. Find where the SDK accepts it (client option or per-run option) in the `.d.ts`.
  - `attach(responseId: string, signal: AbortSignal): AsyncIterable<AgentSnapshot>`
  - `answer(responseId: string, body: AnswerBody, idempotencyKey: string): Promise<void>`
  - `cancel(responseId: string): Promise<void>`
  - `history(conversationId: string): Promise<{ snapshots: AgentSnapshot[]; userTurns: {text: string; attachments: AttachmentRef[]}[]; activeResponseIds: string[]; spentUsd: number }>`
- Also produces `getAgentSource(): AgentSource`, which picks by `FAL_MODE`.

**Live source details**
- Uses `createFalClient({ credentials: process.env.FAL_KEY }).agent`.
- Builds the input as one structured user message:
  - `input_text`
  - `input_image` for image URLs
  - `input_file` for video URLs
  - `fal.input_artifact` for artifacts
- `spentUsd` is `generationSummary(id).totalCostNanoUsd / 1e9`.

**Mock source details**
- The run keyword picks the fixture: "video" → `video`, "which"/"style" → `question`, "expensive" → `cost-approval`,
  "fail" → `failed`, "credit" → `out-of-credit`, "drop" → `dropped` (ends after 2 snapshots). Anything else →
  `image`.
- `attach` resumes a known mock response from where `dropped` left off.
- Media URLs point at `/fixtures/media/*`, which Vite serves from `public/fixtures/media` (copy them there).

- [ ] **Step 1: Write the failing tests:**
  - `mock run yields fixture snapshots in order`.
  - `mock dropped run can be attached and finishes`.
  - `mock answer resumes question fixture to a result`.
  - `abort stops iteration`.
- [ ] **Step 2: Fail. Step 3: Implement. Step 4: PASS.**
- [ ] **Step 5:** Write `scripts/check-key.ts`. It calls only `conversations.create({title:"key check"})` and
  `models.listAgentModels()`, prints the conversation id and the model count, then deletes the conversation. Run
  `FAL_MODE=live npx tsx --env-file=.env.local scripts/check-key.ts`. Expected: an id and a count > 0, with no
  generation charge. If you get a 401 or 403, stop and report it to Diwakar.
- [ ] **Step 6: Commit** with the message `add live and mock agent sources`.

### Task 5: API routes and the SSE writer

**Files:**
- Create:
  - `api/_lib/sse.ts`
  - `api/session.ts`
  - `api/chats/index.ts`
  - `api/chats/[id].ts`
  - `api/chats/[id]/messages.ts`
  - `api/responses/[id]/stream.ts`
  - `api/responses/[id]/answer.ts`
  - `api/responses/[id]/cancel.ts`
  - `api/routes.test.ts`
- Tests call the exported `POST`/`GET` handlers directly with `new Request(...)`, using `FAL_MODE=mock`.

**Interfaces**

Consumes: Task 3 (auth), Task 4 (`getAgentSource`), Task 2 (`toThreadItems`, `isCostApproval`, `StreamEvent`).

`sseResponse(source: AsyncIterable<StreamEvent>, init?: ResponseInit): Response`
- Content type `text/event-stream`.
- Sends `data: <json>\n\n` per event and a `: ping` comment every 15 s.
- Ends after 280 s with a `detached` event.

Routes (all JSON unless SSE):

| Route | Request | Response |
|---|---|---|
| `POST /api/session` | `{code}` | 204 with the cookie, or 401 `{code:"bad-invite"}` |
| `POST /api/chats` | `{title}` | `{id, token}` |
| `GET /api/chats/:id?token=` | | `{items: ThreadItem[], activeResponseId?: string, spentUsd: number}`, or 404 |
| `POST /api/chats/:id/messages` | `{token, text, attachments}` | SSE `StreamEvent`. On a limit: 429 `{code:"daily-limit"}` or 409 `{code:"busy"}` |
| `GET /api/responses/:id/stream?chat=&token=` | | SSE |
| `POST /api/responses/:id/answer` | `{chat, token, inputRequestId, answer, idempotencyKey}` | 204 |
| `POST /api/responses/:id/cancel` | `{chat, token}` | 204 |

Every route except `/api/session` calls `requireSession` and `verifyChatToken`. A response id is only accepted with
its chat's id and token. The mock source and the live source both record a response's chat id: live uses the
snapshot's `fal.conversation_id`, and the route verifies it matches.

`GET /api/chats/:id` interleaves `userTurns` with `toThreadItems(snapshot)` in conversation order.

Auto-reject inside the messages and stream routes, before mapping: for each pending approval where
`isCostApproval` is true, call `source.answer(...{kind:"approval",decision:"reject"})` with key `auto-<inputRequestId>`.
Drop that approval from the items, emit a `notice` with the exact cost line, then attach and keep streaming.

- [ ] **Step 1: Write the failing tests:**
  - `session with good code sets cookie`.
  - `session with bad code 401`.
  - `messages without session 401`.
  - `GET chat with foreign token → 404`.
  - `messages streams snapshot events then ends at finished`.
  - `auto-rejects cost approval and emits notice`.
  - `sixth run in a day → 429 daily-limit`.
  - `second concurrent run → 409 busy`.
  - `stream route reattaches a dropped run`.
  - `cancel returns 204`.
- [ ] **Step 2: Fail. Step 3: Implement.**
  - The 409 busy check uses the session's `activeResponseId`. Store it in the cookie, set when a run starts. Clear it
    on the first request after its response reaches `finished`, checked via `source.attach` peek or the chat GET.
- [ ] **Step 4: PASS.**
- [ ] **Step 5:** Run `vercel dev` with `FAL_MODE=mock`, then `curl -N` the messages route with a session cookie.
  Expected: `data:` lines, then the stream closes.
- [ ] **Step 6: Commit** with the message `add api routes with sse, ownership and auto-reject`.

### Task 6: Uploads straight to fal storage

**Files:**
- Create: `api/uploads.ts`, `src/chat/upload.ts`, `src/chat/upload.test.ts`

**Interfaces:**
- `POST /api/uploads {token, chat, fileName, contentType, size}` → `{uploadUrl, fileUrl}`.
  - The size limits come from Global Constraints. Over the limit returns 413
    `{code:"too-large", limitMb}`.
  - Live: the server calls fal storage's initiate endpoint with the key and returns the signed PUT URL. Read the
    exact endpoint and body from `node_modules/@fal-ai/client`'s `storage` source. Do not guess it.
  - Mock: return `{uploadUrl: "/api/uploads/mock-put", fileUrl: blob-like local URL}`. Add `api/uploads/mock-put.ts`,
    which accepts and discards the bytes.
- `uploadFile(file: File, ctx: {chat: string; token: string}, onProgress: (pct: number) => void): Promise<AttachmentRef>`
  uses an `XMLHttpRequest` PUT for progress.
- **Fallback.** If the live initiate cannot run from a function, route the bytes through `api/uploads/proxy.ts` with
  a 4 MB cap. Record that limit in the README.

- [ ] **Step 1: Write the failing tests:**
  - `too-large video returns 413 with limitMb 100`.
  - `uploadFile reports progress and returns image ref for image/*`.
  - `returns file ref for video/*`.
- [ ] **Steps 2–4:** Fail, implement, PASS. **Step 5: Commit** with the message `add direct uploads to fal storage`.

### Task 7: Client stream reader and `useChat`

**Files:**
- Create: `src/chat/sse.ts`, `src/chat/useChat.ts`, `src/chat/history.ts`, and tests beside each.

**Interfaces:**
- Consumes: `StreamEvent`, `ThreadItem`, `AttachmentRef` (Task 2), and the routes (Task 5).
- `readSse(res: Response, onEvent: (e: StreamEvent) => void, signal: AbortSignal): Promise<void>`
- `history.ts`:
  - `type ChatMeta = {id; token; title; updatedAt; activeResponseId?}`
  - `listChats(): ChatMeta[]` (newest first)
  - `upsertChat(m: ChatMeta)`
  - `groupByDay(list, now): {label: "Today"|"Yesterday"|"Earlier"; items}[]`
  - Storage key `ca_chats_v1`.
- `useChat(chatId?: string)` returns
  `{ items, status: "idle"|"running"|"waiting"|"error", spentUsd, send(text, attachments), answer(item, answer), stop(), startNew() }`.
  - **Reducer:** each snapshot replaces the items of its response. The user turn is kept and earlier responses are
    untouched.
  - **Starting a run:** `send` on a new chat calls `POST /api/chats` first (title = the first 60 characters of the
    text), then upserts the `ChatMeta`.
  - **Tracking the run:** store `activeResponseId` on the first snapshot and clear it at `finished`.
  - **Recovery:** on `detached`, or a network error while running, reattach via the stream route with backoff of
    1 s, 2 s, 4 s, then show an error notice with action `retry`.
  - **Opening a chat:** opening a chat with `activeResponseId` reattaches, and never POSTs messages again.

- [ ] **Step 1: Write the failing tests:**
  - `readSse splits events across chunk boundaries`.
  - `snapshot replaces same-response items`.
  - `send while running is ignored`.
  - `reattaches with stored responseId, never re-POSTs`.
  - `detached event triggers reattach`.
  - `three failed reattaches yield retry notice`.
  - `groupByDay buckets Today/Yesterday/Earlier`.
- [ ] **Steps 2–4:** Fail, implement, PASS. **Step 5: Commit** with the message `add sse reader, chat hook and local history`.

### Task 8: Thread components

**Load first:** `emil-design-eng`, `transitions-ui-generation`, `better-typography`. Say which you loaded.

**Files:**
- Create: `src/thread/{Thread,UserMessage,AssistantText,ActivityLine,PlanCard,OperationCard,ImageResult,VideoResult,ErrorNotice}.tsx`,
  `src/ui/{Button,Chip,Progress,Lightbox}.tsx`, `src/thread/thread.test.tsx`

**Interfaces:**
- Consumes `ThreadItem`.
- `Thread({items, onUseInNext(artifactRef), onAction(action)})` renders one component per `kind`.
  - It sticks to the bottom unless the user has scrolled more than 80 px up.
- `AssistantText` renders paragraphs, lists and links only. It parses text into React nodes and never uses
  `dangerouslySetInnerHTML`.
- `OperationCard`:
  - mono metadata line: `name · model · mm:ss`
  - a `Progress` bar, indeterminate when `total` is missing
  - the error text when the task fails
- **Result cards:**
  - When the result arrives, the operation card morphs into the result card. It keeps the same size via framer
    `layoutId={operation id}`, and the media develops from `blur(12px)` to none over 250 ms, ease-out.
  - `ImageResult` opens `Lightbox` on click.
  - `VideoResult` is `<video controls playsInline preload="metadata">`.
  - Both have Download (an `<a download>` to the url) and "Use in next message".
  - Media `onError` shows "This file has expired. Ask for it again."

- [ ] **Step 1: Write the failing tests:**
  - `renders one component per kind`.
  - `operation shows 60% for 3/5`.
  - `image onError shows expired notice`.
  - `Use in next message calls back with artifact ref`.
  - `assistant text does not render raw HTML`.
- [ ] **Steps 2–4:** Fail, implement, PASS.
- [ ] **Step 5:** Run `vercel dev` in mock mode. Hook the thread into `App`, send "make a video", and check the
  progress then the morph in the browser at 1440 px and 390 px.
- [ ] **Step 6: Commit** with the message `add thread components`.

### Task 9: Composer, attachments, questions and approvals

**Files:**
- Create: `src/composer/{Composer,AttachButton,AttachmentChip,StarterPrompts}.tsx`,
  `src/thread/{QuestionCard,ApprovalCard}.tsx`, `src/composer/composer.test.tsx`, `src/thread/cards.test.tsx`

**Interfaces:**
- Consumes `uploadFile` (Task 6) and `useChat` (Task 7).

**Composer**
- Auto-grows to 8 lines.
- Enter sends and Shift+Enter adds a new line. The Send button becomes Stop while `status === "running"`.
- Send is disabled while any upload runs or the text is empty.
- Takes attachments by picker, drag and drop, or paste.
- A pasted `http(s)` URL ending in an image or video extension becomes a chip.
- `addArtifact(ref)` is exposed for "Use in next message".

**StarterPrompts** shows four prompts on an empty chat; a tap fills the composer without sending. Exact text:
1. "A product photo of a ceramic coffee cup on a linen table, morning light"
2. "A 5-second video of rain running down a tram window at night"
3. "Turn my photo into a watercolour painting" (opens the picker)
4. "Animate my photo with a slow camera push-in" (opens the picker)

**QuestionCard**
- Chips act as a radio group, or as toggles when `multiple` is set.
- A text field appears when `allow_text` is set.
- Submit requires every question to be answered.
- It makes one idempotency key (`crypto.randomUUID()`) on mount and reuses it on retry.
- After answering, it collapses to `Answered: <labels>`.

**ApprovalCard** shows Approve and Reject, and the same one-key rule applies.

- [ ] **Step 1: Write the failing tests:**
  - `Enter sends, Shift+Enter adds newline`.
  - `send disabled during upload`.
  - `starter prompt fills without sending`.
  - `answer submits once` (a double click makes one call with the same key).
  - `multiple=false allows one option`.
  - `answered card collapses to labels`.
  - `too-large chip shows "Videos up to 100 MB"`.
- [ ] **Steps 2–4:** Fail, implement, PASS.
- [ ] **Step 5:** In mock mode, the "which style" prompt brings up the question card, answering it gives a result,
  and the "expensive" prompt gives the cost line with no Approve button.
- [ ] **Step 6: Commit** with the message `add composer, attachments, questions and approvals`.

### Task 10: History rail, routing, invite gate and demo

**Files:**
- Create: `src/rail/HistoryRail.tsx`, `src/app/InviteGate.tsx`, `src/demo/DemoChat.tsx`, `src/demo/demo-chat.json`,
  `src/app/app.test.tsx`
- Modify: `src/app/App.tsx`

**Interfaces:**
- **Routes:**
  - `/` is a new chat.
  - `/c/:id` reads the token from `listChats()`. If the id is unknown, redirect to `/` with a toast "That chat isn't
    in this browser."
  - `/invite` is the gate.
  - `/demo` is the read-only demo.
- **The app shell** calls `GET /api/chats/:id` on open. A 401 sends the user to `/invite`.
- **HistoryRail:**
  - "New chat" at the top, then `groupByDay` sections.
  - The spend line `$0.42 spent this chat` is mono and muted, with two decimals.
  - On screens under 768 px it becomes a Radix Dialog drawer.
- **InviteGate:**
  - One labelled field, "Invite code", with the error under the field: "That code didn't work. Check the email
    for the exact code."
  - A "See a demo chat" link.
- **DemoChat** renders `demo-chat.json` through `Thread` with no composer. A muted line above it reads "A recorded
  example. Nothing here runs live."
  - Until a live recording exists, `demo-chat.json` is built from the mock fixtures.

- [ ] **Step 1: Write the failing tests:**
  - `401 redirects to /invite`.
  - `bad invite shows error under field`.
  - `unknown chat id redirects home with toast`.
  - `demo has no composer`.
  - `rail groups chats by day`.
- [ ] **Steps 2–4:** Fail, implement, PASS. **Step 5: Commit** with the message `add history rail, invite gate and demo`.

### Task 11: Deploy, then the live check (needs credit)

**Deploy** (no credit needed)
- [ ] **Step 1:** Create the Vercel project and set `FAL_KEY`, `INVITE_CODES`, `SESSION_SECRET` (generate it with
  `openssl rand -hex 32`) and `FAL_MODE=live`. Set the Node version to 22.x and confirm the runtime is ≥ 22.22 in the
  build log.
- [ ] **Step 2:** Deploy. On the deployed URL, check that the invite gate, `/demo` and a 401 for API calls without a
  session all work.

**Live check** (only once Diwakar confirms there is credit; spend nothing before that)
- [ ] **Step 3:** One image run. Save the real snapshots to `fixtures/runs/live-image.json`. Diff their shape against
  `image.json`, fix `types.ts`, `toThreadItems` and `isCostApproval` where reality differs, and re-run the tests.
- [ ] **Step 4:** One short video run. Refresh mid-run and confirm the progress card resumes.
- [ ] **Step 5:** Record the demo chat (one image refined into a video). Copy its media to `public/demo/` and
  replace `demo-chat.json`.
- [ ] **Step 6: Commit** with the message `confirm live shapes and record demo chat`.

### Task 12: Polish and review gates (from CLAUDE.md)

- [ ] **Step 1:** Run `break-ui` on Thread, Composer and Rail. Check:
  - a 4,000-character prompt
  - a 200-character chat title
  - a 30-chat history
  - an empty chat
  - a 9:16 video
  - a 21:9 image
  - 320 px width

  Fix every break.
- [ ] **Step 2:** Run `interface-review` and `review-animations`. Fix the largest fault first.
- [ ] **Step 3:** Screenshot `/`, a finished chat, the question card, `/invite` and `/demo` at 1440 px and 390 px in
  the browser, and look at each one.
- [ ] **Step 4: Commit** with the message `polish from break and review passes`.

### Task 13: README and write-up (required by the brief; protected half day)

**Files:**
- Create: `README.md` and `docs/WRITEUP.md` (one page).

- [ ] **Step 1:** Write `README.md`. At the top, put the V1 and V2 lists copied from spec section 9. Then:
  - the live link and access ("The invite code is in the submission email; `/demo` needs none")
  - setup steps
  - environment variable names
  - `npm i`, `npm run dev`, `npm test`
  - how to run mock mode
  - the session limits and the cost cap
  - the upload limits
  - the known gaps: per-browser history, and the cookie-based rate guard
- [ ] **Step 2:** Write `docs/WRITEUP.md`, one page with four sections: the user problems focused on, the features
  chosen and why, what was left for V2 and why, and what was learned. State plainly whether the live link ran on
  real credit.
- [ ] **Step 3: Commit** with the message `add readme and write-up`. Push to a **public** GitHub repo only after
  Diwakar says yes.
