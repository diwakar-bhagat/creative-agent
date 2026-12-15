# Write-up

## The user problems I focused on

A person asking an agent for an image or a video hits four problems, in this order:

1. **The empty box.** They don't know what to type or what the agent can do. So the first screen
   gives four starter prompts that fill the box without sending, two of them using your own photo.
2. **The wait.** A video takes minutes. A spinner with no end feels broken. So the thread shows
   what the agent is doing right now: its plan, each task with its model, elapsed time and progress,
   and the result arriving in the same card.
3. **Losing work.** A refresh or a dropped connection during a three-minute video must not lose it,
   or pay for it twice. The browser stores the running response id and re-attaches to it; it never
   posts the message again.
4. **Not knowing what went wrong.** Every failure has its own line and one next step: a failed task,
   no credit, no network, a file too large, a run over the cost cap.

## The features I chose, and why

- **A live thread, not a result page.** Seeing the agent plan, ask and work is what makes it an agent
  rather than a form.
- **Questions as tap cards.** The agent often asks one thing before it starts. Tapping "Film grain"
  is faster than typing it, and the card collapses to your answer so the thread stays readable.
- **"Use in next message".** Most creative work is refining: make this warmer, now animate it. One
  tap puts the result into the next message.
- **Re-attach and Stop.** These protect the person's time and money, so they were worth doing properly.
- **An invite gate, a $0.25 cap and 5 runs a day.** A public link that spends real credit is a liability.
  The demo chat lets anyone without a code see the whole flow.
- **Mock mode.** I had no fal credit. Replaying recorded runs through the same interface let me build
  and test every state, including the failures, without spending anything.

## What I left for V2, and why

Login comes first: it fixes the two real gaps, history that follows you and limits that clearing
cookies can't reset. I left it out because it adds a database and an auth flow, and the core loop
mattered more within two days. A model and format picker comes next, for people who already know
what they want. Saved recipes, side-by-side variations, audio and 3D, and sharing follow. Each is
useful, but none of them matters if the first prompt doesn't come back as an image.

## What I learned

- **Snapshots, not events.** The SDK sends the whole response state each time. Treating each one as
  a replacement, through one pure mapping function, removed a whole class of ordering bugs, and made
  the mapper easy to test.
- **Ids are only unique where they say they are.** In the browser check, a second result hid the
  first: both runs reused the same operation id, so the morph animation treated them as one element.
  Namespacing ids by turn fixed it. A test now pins it.
- **The cost cap lives on the account.** `safetyCapUsd` is a preference, not a per-run option, so the
  server sets it once and also rejects over-cap approvals itself.
- **Check the key early.** A free check showed the key lacks the AGENT preset. Better to find that
  out on day one than in front of a reviewer.

**Was the live link run on real credit?** No. There was no credit when this was written, and the
key needs the AGENT preset. Every flow was built and checked in mock mode, against the SDK's types.
The plan is to spend a small amount of test credit on a final live check before submitting.
