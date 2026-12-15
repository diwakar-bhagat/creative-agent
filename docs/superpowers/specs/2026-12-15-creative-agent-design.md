# Creative agent: design

Date: 2026-12-15. Status: draft for approval. fal key with the AGENT preset: ready. Credit: **none yet**. Test credit has been
requested from GoStudio, with a minimal top-up as the fallback, spent only on the final live checks (see Mock mode).

## 1. Intent

This is the GoStudio Product Engineering Intern assignment: a chat web app where a person says what image or
video they want, an agent built on the fal Agent SDK makes or edits it, and the result shows up in the thread.
The references are fal.ai/agent and pollo.ai/agent.

The grader is a reviewer opening a live link for the first time. They judge four things: a first-time user gets
a result without help, the features chosen are the ones that matter, the core flow works and fails gracefully,
and the trade-offs can be explained. **The goal is to show product judgement in working software, not to clone
fal.ai/agent.** Diwakar must be able to explain every line in the review call, so the code stays small and plain.

The time budget is 1 to 2 days of focused work, and submission is due within 5 days.

## 2. Goals, non-goals, anti-goals

**Goals**
- A reviewer with the invite code types a request and gets an image or video back on the first try.
- They can always see what the agent is doing: thinking, a running task with progress, a question waiting for
  them.
- Refreshing the page or losing the connection never loses a running generation.
- Every failure says what happened and what to do next.

**Non-goals for V1** (they go on the V2 list, section 9)
- Accounts and login.
- Model picker.
- Saved skills.
- Audio and 3D generation.
- Sharing.
- Our own database.

**Anti-goals** (any of these fails the submission even if the code works)
- The live link spends Diwakar's fal credit for anyone who finds it.
- One reviewer can see another reviewer's chats.
- A blank screen or a spinner that never ends.
- Fake data presented as real.
- Generic "AI" styling: purple gradients, sparkle icons, glassmorphism.

## 3. Constraints (from the SDK docs, read 2026-12-15)

- **Package.** The SDK is `@fal-ai/client`, pinned at `1.11.0-alpha.4`, and used as `createFalClient({ credentials }).agent`.
  It needs Node 22.22 or later.
- **Key.** `FAL_KEY` holds a key with the AGENT permission preset. The docs say it must never reach the browser.
- **Streaming.** `agent.stream()` and `agent.responses.stream(id)` yield **whole response snapshots**: replace the
  UI state on each one, never append. A stream stops at `fal.phase === "waiting_for_input"`.
- **Snapshot contents.** Each snapshot carries `status`, `output[]`, `artifacts`, `pending_inputs`, `error` and
  `fal.activities`.
  - `output[]` items are `message`, `fal.operation` (with `progress`), `fal.artifact` and `fal.input_request`.
  - `fal.activities` lists tool and reasoning steps.
- **Server work outlives the connection.** Closing a stream does not stop fal's work. `responses.stream(id)`
  re-attaches to a running response, and `responses.cancel(id)` stops it.
- **Questions and approvals.**
  - Each question has `options[]`, `multiple` and `allow_text`.
  - An approval is `approve` or `reject`.
  - Answer with `responses.answer(id, { input_request_id, answer }, { idempotencyKey })`.
- **Media in.** Attachments go in as `input_image` (`image_url`), `input_file` (`file_url`, `mime_type`) or
  `fal.input_artifact` (`artifact_id`). They are URLs, not uploads, so files go to fal storage first.
- **Media out.** A `fal.artifact` has a `media_type` and `files[]` with `url` and `mime_type`. A URL can expire
  (`url_expires_at`).
- **History.** fal stores conversations: `conversations.list`, `.retrieve` and `.items.list` (paged). Self-serve
  accounts keep them forever. All invited users share **one fal account**, so fal's list is everyone's chats.
- **Cost.** `conversations.generationSummary(id)` gives `totalCostNanoUsd`. `safetyCapUsd` defaults to 5: above
  that the agent asks for confirmation.
- **Vercel limits.** A function body can be at most 4.5 MB, and a function runs for a limited time (300 s on
  Hobby).

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Vite + React SPA with `api/` Node functions on Vercel | One repo and one deploy, in Diwakar's default stack. Functions are time-limited, so long videos rely on re-attaching by response id, which the SDK supports. | **Picked** |
| B | Next.js on Vercel | Same deploy, but it leaves the default stack, and this app has no SEO or server-rendering need. | Dropped |
| C | Vite SPA + a long-running Hono server on Render or Fly | No time limits, but two deploys, cold starts and more to explain. | Kept as the fallback if Vercel limits bite |

Cloudflare Workers was ruled out: the alpha SDK needs Node 22.22 and the `File` global.

**Access: invite code** (Diwakar's call). The code goes in the submission email. Anyone without it sees a
read-only demo chat, so the live link never spends credit for strangers.

## 5. What the user sees

One screen. A narrow left rail holds the history, and the main column holds the thread and the composer.

```
┌───────────────┬──────────────────────────────────────────────┐
│ + New chat    │  Make a 6s video of rain on a tram window    │  ← user bubble
│               │                                              │
│ Today         │  ▸ Planning · 4s                             │  ← activity line (collapsible)
│ Rain on tram  │  I'll make a still first, then animate it.   │  ← assistant text
│ Coffee ad     │  ┌──────────────────────────────┐            │
│               │  │ Image · flux · ▓▓▓▓▓░░ 62%   │            │  ← progress card
│ Yesterday     │  └──────────────────────────────┘            │
│ Logo ideas    │  ┌──────────────────────────────┐            │
│               │  │  [ image ]                    │  ↓  ↻     │  ← result card: download, use in next message
│               │  └──────────────────────────────┘            │
│               │  ┌ Which look? ─────────────────┐            │
│               │  │ ( Film grain ) ( Clean ) [__] │  Send     │  ← question card
│               │  └──────────────────────────────┘            │
│ $0.42 spent   │ ┌──────────────────────────────────────────┐ │
│ this chat     │ │ 📎  Describe an image or video…     Send │ │  ← composer (attach, URL paste, stop)
└───────────────┴──────────────────────────────────────────────┘
```

**First visit**
1. An invite screen asks for one field: "Invite code", with a "See a demo chat" link under it.
2. Once in, the empty state shows the composer and four starter prompts, two for images and two for videos, one
   of each using an attachment. One tap fills the composer and does not send.

**While it works**
- The thread redraws from each snapshot.
- Activities show as one muted line ("Searching models · 3s") that expands to show the steps.
- Each `fal.operation` shows as a progress card with its kind, its model name, a progress bar when `total` is
  known (an indeterminate bar otherwise) and the elapsed time.
- The Send button becomes **Stop**, which calls `responses.cancel`.

**Results**
- Images show as cards and videos in a native `<video controls>`.
- Each result has **Download** and **Use in next message**. The second adds it to the composer as an
  `fal.input_artifact` chip, so the user can refine it without uploading again.
- Clicking an image opens it full size.

**Questions and approvals**
- A question shows as a card with option chips, plus a text field when `allow_text` is set. Multiple choice uses
  chips that toggle.
- An approval shows a summary and **Approve** / **Reject**.
- Answered cards collapse to one line showing the answer.

**Attachments**
- The user can attach image or video files (button, drag and drop, or paste) or paste a URL.
- Each attachment shows as a chip with a thumbnail and upload progress. Send waits until uploads finish.
- Size limits: images up to 20 MB, videos up to 100 MB. Anything larger gets a plain error on the chip.

**History**
- The rail lists this browser's chats, newest first, grouped Today / Yesterday / Earlier. Opening one loads its
  items from fal.
- "New chat" sits at the top.
- The chat's spend shows at the foot of the rail, from `generationSummary`.

**Refresh mid-run.** The running response id is saved per chat, and opening the chat re-attaches to the stream.
The reviewer sees the progress card pick up where it was.

## 6. Architecture

```
Browser (Vite + React)
   │  fetch + SSE (text/event-stream), cookie: invite session
   ▼
Vercel functions api/*  (Node 22, holds FAL_KEY)
   │  @fal-ai/client .agent
   ▼
fal Agent  (stores conversations, runs generations)
```

### API routes

Every route except `/api/session` checks the invite session.

| Route | Does |
|---|---|
| `POST /api/session` | Checks the code against `INVITE_CODES`. Sets an HMAC-signed, httpOnly cookie (`SESSION_SECRET`) that holds a random owner id. |
| `POST /api/chats` | Creates a fal conversation and returns `{ id, token }`. The token is an HMAC of `ownerId + conversationId`. |
| `POST /api/chats/:id/messages` | Builds the structured user message (text + parts) and calls `agent.stream({ conversation, input })`. Pipes each snapshot to the browser as an SSE event, trimmed to what the UI needs. Ends when the stream ends or 280 s pass, sending `{ type: "detached", responseId }` in the second case. |
| `GET /api/responses/:id/stream` | Re-attaches with `agent.responses.stream(id)`, the same SSE shape. |
| `POST /api/responses/:id/answer` | Calls `responses.answer`. The browser sends an idempotency key made once per answer. |
| `POST /api/responses/:id/cancel` | Calls `responses.cancel`. |
| `GET /api/chats/:id` | `conversations.retrieve` + `items.list` (paged), plus `generationSummary`. Returns the thread and its `active_response_ids`. |
| `POST /api/uploads` | Returns what the browser needs to upload straight to fal storage. The file bytes never pass through our function, so the 4.5 MB limit does not apply. |

**Ownership: our privacy rule.** Every route that takes a chat or response id also takes the chat token and
checks it against the cookie's owner id. A response id is accepted only together with its chat's token. This
stops one reviewer opening another's chats, even though they share one fal account.

**History list.** The browser keeps `[{ id, token, title, updatedAt, activeResponseId? }]` in `localStorage`.
fal's own `conversations.list` is never shown, because it holds everyone's chats. The trade-off: history belongs
to the browser, not to a person. That is written up as a V2 reason for login.

**Demo chat.** `src/demo/demo-chat.json` holds a real thread Diwakar ran himself, with its real outputs copied
to `public/demo/`. It is rendered read-only by the same thread components, with a visible line saying it is a
recorded example.

**Rate guard.** Each session may have at most 1 response running at once, at most 30 messages a day and at
most **5 generations a day per invite code**. Generations are counted from `fal.operation` items that reach
`completed`, and the count is kept in the signed cookie. The
counter sits in the signed cookie, which is good enough against a curious reviewer, not against an attacker. The
real ceiling is the cost cap below and the credit balance, and the write-up says so.

**Cost cap (Diwakar's call).** `safetyCapUsd` is set to **0.25** on every run. When fal asks for an approval because a
request would cost more than that, the server answers `reject` by itself and never shows the card. The thread shows
one line: "That would cost over $0.25, the demo limit. Asking for a cheaper version." The agent then continues with a
cheaper plan. Every other approval reaches the user as normal.

### Mock mode (build without credit)

`FAL_MODE=mock` swaps the fal client for a replay source behind the same interface (`api/_lib/agent-source.ts`:
`live` | `mock`). It replays recorded snapshot sequences from `fixtures/runs/*.json` with realistic delays, and
covers every path the UI handles:

- an image result
- a video result with progress
- a clarification question, then the result after the answer
- an over-cap approval that is auto-rejected
- a failed operation
- out of credit
- a dropped stream that re-attaches

The fixtures are hand-written from the SDK's documented types until real snapshots exist. Once credit is
available, one live run per scenario replaces them where possible.

Media in mock mode is local sample files in `fixtures/media/` that Diwakar owns or made, so nothing borrowed is
shown as generated output. Uploads in mock mode store to memory and return a local URL.

Mock mode is for development and tests only. The deployed app runs `live`, and the UI never claims a mock result
is real.

**Credit is spent on, in order:**
1. one live image run, to confirm the real snapshot shapes against the fixtures;
2. one short video run;
3. recording the demo chat;
4. the final end-to-end check on the deployed link.

### Environment variables

| Name | Purpose |
|---|---|
| `FAL_KEY` | A fal key with the AGENT preset. Server only. |
| `INVITE_CODES` | Comma-separated codes. |
| `SESSION_SECRET` | 32+ random bytes for HMAC. |
| `FAL_MODE` | `live` (default) or `mock`. |

## 7. Front-end components

The stack is Vite, React 18, TypeScript, Tailwind v4 and framer-motion. State lives in one reducer per open
chat, with no global store library.

```
src/
  app/App.tsx                 layout: rail + thread; routes / , /c/:id , /demo , /invite
  app/InviteGate.tsx          one-field form, error under the field, demo link
  chat/useChat.ts             loads a chat, sends, re-attaches, answers, cancels; holds the reducer
  chat/sse.ts                 fetch-based SSE reader (POST-capable), abort, backoff reconnect via /responses/:id/stream
  chat/snapshot.ts            pure: AgentResponseView → ThreadItem[] (the one place that knows fal's shapes)
  chat/history.ts             localStorage list, grouped by day
  thread/Thread.tsx           scroll container, stick-to-bottom unless the user scrolled up
  thread/UserMessage.tsx      text + attachment thumbnails
  thread/AssistantText.tsx    markdown-light text (paragraphs, lists, links), no HTML injection
  thread/ActivityLine.tsx     "Planning · 4s", expands to steps
  thread/PlanCard.tsx         fal.block kind "plan": numbered steps with status
  thread/OperationCard.tsx    running task: kind, model, progress, elapsed; failed state with message
  thread/ImageResult.tsx      image, open full size, download, "Use in next message"
  thread/VideoResult.tsx      <video controls playsInline>, poster when given, same actions
  thread/QuestionCard.tsx     options as chips, multiple, allow_text field, submit; answered → one line
  thread/ApprovalCard.tsx     summary, Approve / Reject
  thread/ErrorNotice.tsx      failed / cancelled / network lost, with the one next action
  composer/Composer.tsx       auto-growing textarea, Enter to send, Shift+Enter newline, Send ↔ Stop
  composer/AttachButton.tsx   file picker, drag and drop, paste; URL detection
  composer/AttachmentChip.tsx thumbnail, upload progress, remove, error
  composer/StarterPrompts.tsx four prompts on an empty chat
  rail/HistoryRail.tsx        new chat, grouped list, spend line; drawer on phones
  ui/                         Button, Chip, Progress, Lightbox (Radix Dialog), Toast
api/
  _lib/fal.ts                 createFalClient once
  _lib/auth.ts                cookie sign/verify, chat tokens, rate guard
  _lib/sse.ts                 write snapshots as SSE, heartbeat every 15 s
  session.ts, chats/…, responses/…, uploads.ts
```

**`snapshot.ts` is the heart of the app.** It is a pure function and the only file that reads fal's types, so an
alpha SDK change touches one file. It is unit-tested against recorded snapshots saved from real runs.

## 8. Design direction

The direction comes from Diwakar's own work. The Portfolio DESIGN.md sets one quiet column, a few greys, one
accent and no decoration. Tillwright sets proof-first copy that names what can go wrong. The design-taste skill
is written for marketing sites, so only its copy and motion rules apply here, not its page plans.

**Colour**
- Light and dark themes follow the system setting, using the Portfolio tokens: `--bg` `#F6F6EF` / `#0C0D0E`,
  `--fg`, `--muted`, `--rule`.
- There is one accent, `#C2410C` / `#F28C4B`, used for the running state, focus and the primary button only.
- The generated media carries the colour; the chrome stays grey.

**Type**
- System sans for messages, 15 px, line height 1.6.
- System mono at 13 px for metadata: model names, timings, spend, status.

**Shape**
- Cards are a hairline `--rule` border with a 10 px radius and no shadow.
- Media sits full width in the column, up to 640 px.

**Motion** (emil-design-eng baseline, transitions-ui-generation for the reveal)
- When a result lands, its progress card morphs into the media card. It keeps its size and the image develops
  from blur, about 250 ms.
- Chips and cards enter at 150 to 200 ms with ease-out. Exits are faster.
- There is no motion for its own sake, and with reduced motion everything is instant.

**Copy**
- Plain verbs: "Describe an image or video", "Use in next message", "Stop".
- Errors say what happened and the next step: "fal is out of credit for this demo. Try the demo chat, or ask
  Diwakar for a fresh code."

**Never**
- Sparkle icons, a gradient, an emoji as decoration, or a "Generating magic…" label.

**Phones.** The rail becomes a drawer, the composer sticks to the bottom above the keyboard, and every tap
target is at least 44 px.

## 9. Scope

**Version 1: ships live**
1. Prompt → agent thread that updates live, with activity, plan, progress cards, and image and video results.
2. Questions and approvals as tap cards.
3. Attach images and videos (files or URLs), and "Use in next message" for refining a result.
4. Conversation history for this browser: list, reopen, new.
5. Survives refresh and dropped connections (re-attach by response id), plus Stop.
6. Invite gate, a read-only demo chat and starter prompts for the first visit.
7. Graceful failure: a failed task, out of credit, network lost and upload too large each get their own notice.
8. Spend per chat.

**Version 2: next, in priority order**
1. Login: history that follows the person across devices, plus a per-user spend cap.
2. Model and format picker (aspect ratio, duration, resolution), for users who know what they want and are tired
   of being asked.
3. Saved skills: one-click recipes such as "product shot on white" or "animate this still".
4. Side-by-side variations and a gallery view of every generation in a chat, to compare takes.
5. Audio and 3D outputs, already supported by fal, which need their own players.
6. Share a chat by link (fal supports sharing).

## 10. Build order (inside the 1–2 day budget)

1. **Fixtures and mock source (≤2 h, no credit).** Hand-write the scenario fixtures from the SDK types and build
   the `mock` agent source. A free check confirms the key and API shape: `conversations.create` and
   `models.listAgentModels`, which run no generation.
2. The API routes and auth, plus `snapshot.ts` with tests against the fixtures.
3. Thread, composer, and progress and result cards. **The core flow end to end in mock mode, deployed to Vercel.**
   When credit arrives: one live image run, fixtures corrected, and the live flow confirmed. **This is the
   checkpoint: if time runs short, this ships.**
4. Questions and approvals, then re-attach and Stop.
5. Attachments, then history, then the invite gate and the demo.
6. Polish: motion, phone layout, error states, and the break and review passes required by CLAUDE.md.
7. README (setup, env names, run, V1/V2) and the one-page write-up are **required** by the brief and get protected
   time (half a day reserved). The demo video is optional and comes last.

## 11. Calls made during review (the builder's, check them)
- The brief's hard requirements are only: the core flow end to end, a README (setup, env names, run, V1/V2
  lists), a one-page write-up and a public repo. Model choice, skills, audio, login and sharing are listed in the
  brief as ideas, not requirements, so V2 stands.
- The demo chat is recorded from the deployed app once credit exists. Until then the demo route replays the mock
  fixtures and is labelled as a recorded example.
- If no credit arrives before submission, the README and write-up say so plainly. They then point reviewers to
  mock mode (`FAL_MODE=mock`) and to running live with their own key. Nothing is passed off as a live result.

## 12. Left to the builder
- Exact SSE trimming: which snapshot fields go to the browser.
- How fal storage is reached from the browser. The client's storage `upload` needs an initiate call through our
  route; confirm it in the spike. **Fallback:** cap uploads at 4 MB through the function and say so in the
  README.
- Markdown subset and sanitisation.
- Lightbox details.
