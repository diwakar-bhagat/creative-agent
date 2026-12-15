# Creative agent: from take-home to product

Date: 2026-12-16. Approved in conversation ("yeah go ahead").

## Intent

Calling fal is table stakes: every submission does it. This app should differ in the loop a
creative person actually lives in, done with taste: direct the shot before paying for it, get
options instead of one try, refine the one you like, and keep your brand across chats. The
interface should read as one finished product, built on Benji Taylor's approach (one quiet
column, a few greys, rows of name + short description + number, small slow details) and the
transitions.dev motion language.

**Who it is for (my call, not yet confirmed):** a small brand or social team making product
images and short ad clips. This decides what the shot card asks for (product, setting, light,
aspect for the channel) and which refine actions come first (variations, change aspect,
extend). If the user names another audience, Phase 2 changes; Phase 1 does not.

## Goals

- One visual system on every page: invite, demo, chat, errors, toasts.
- Motion that explains state, the same everywhere: the dot build-up means "being made", the
  beam means "the agent is working", shimmer means "still thinking".
- Direction before spend, options, refine in place, brand memory (Phase 2).
- Safe to put in front of real people: accounts, durable storage, spend limits, monitoring.
- A choice of director model: Claude, Gemini or GPT.

## Non-goals

- Replacing fal's agent. The brief requires the fal Agent SDK; it stays the maker.
- A general chat assistant. Every screen serves making images and video.
- A canvas or node editor in V1.

## Anti-goals (a failure even if it works)

- Generic "AI app" look: sparkle icons, purple gradients as decoration, template copy.
- Motion for its own sake: an effect that plays on every route change or every list row.
- Spending the user's money without showing the estimate first.
- Shipping a paid font file (Saans) in a public repo without a licence that allows it.

## Constraints

- Stack stays: Vite + React + TypeScript, Tailwind v4, Vercel functions, `@fal-ai/client`.
- Fonts: Inter (OFL) for text and headings, Roboto Mono (OFL) for labels and numbers, both
  self-hosted. Saans only if the user's licence covers web embedding in a public repo.
- Motion: transitions.dev snippets verbatim, the UI generation runtime vendored with its
  licence (`src/vendor/ui-generation`), libraries.dev packages from npm. UI feedback under
  300ms; build-ups are moments, never loading states.
- FAL_KEY and every model key stay server-side. Spend is capped per run ($0.25 today).
- Before any UI work is called done: break-ui, interface-review, desktop and phone screenshots.

## Approaches considered (how to sequence it)

1. **Polish first, then purpose, then production, then models** (picked). Each phase ships on
   its own and the next builds on a consistent base. Cost: the shot card waits a phase.
2. **Purpose first.** Build the shot card and variations on today's look, restyle after.
   Rejected: every new screen would be restyled twice.
3. **Production first.** Accounts and storage before any product change. Rejected: hardens a
   product whose core loop is not settled yet; the take-home is judged on the experience.

## The design

### Phase 1: one system on every page

- Type scale shared by all pages: display (hero h1), title, body, label (Roboto Mono, for
  tags, times and money). Pages stop setting their own sizes.
- History rail as Benji-style rows: chat name, a short description of what it made
  ("2 images", "1 video"), and its cost in mono on the right. The footer's single "spent this
  chat" line goes away; every row carries its own number.
- One "being made" signal: a result that arrives during a live run builds up with the
  transitions.dev image generation effect; a result loaded from history appears with the
  skeleton reveal, so reloading never replays the moment.
- Invite and demo pages share the chat's header, heading and box finish.
- Then the break and review passes.

### Phase 2: the purpose

- **Shot card.** The director model turns the request into an editable card: subject, setting,
  light, framing, aspect, model, cost estimate. Nothing is spent until the user sends it.
- **Variations.** 2 to 4 results side by side; pick one, branch from it.
- **Refine in place.** Remix, change aspect, extend (video), upscale, from the result.
- **Brand kit.** Colours, references and words to avoid, carried into every shot card.

### Phase 3: production

- Accounts instead of invite codes; per-user spend limits enforced on the server.
- Results copied to our own storage on arrival, since fal's links expire.
- Error tracking, end-to-end tests of the main loop, a live Vercel deploy.

### Phase 4: director model choice

- A "Director" pill in the composer: Claude, Gemini, GPT, behind one server adapter.
- A default model; the shot card names the model that wrote it.
- To verify first: whether the fal Agent SDK accepts a planner model, or whether the director
  runs as our own step before the fal call.

## Left to the builder

Exact copy on each screen (in the product's voice, plain words), the type scale's pixel values,
which refine actions show first, and storage provider choice in Phase 3.

## Plans

Each phase gets its own plan in `docs/superpowers/plans/`. Phase 1 first.
