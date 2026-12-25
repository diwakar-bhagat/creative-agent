/** What the guided tour says and points at. One idea a card. */
export type TourStep = {
  title: string;
  text: string;
  /** Selectors to point at: the first one on screen wins (the chat list is a button on a phone). None: a card in the middle. */
  target?: string[];
};

export type Mode = "live" | "mock";

/** The new-chat screen, for someone who has just signed in. */
export function homeSteps(mode?: Mode): TourStep[] {
  return [
    {
      title: "Take a one-minute tour",
      text: "You describe a picture or a short video, and an agent plans it and makes it. Here is what each part does.",
    },
    {
      title: "Say what you want",
      text: "Write it like you would tell a person. The agent picks the model and writes the detailed prompt.",
      target: ['[data-tour="composer"]'],
    },
    {
      title: "Add your own picture or video",
      text:
        mode === "mock"
          ? "Attach a file, drop it on the box, or paste a link to it. Up to 4 a message. While this site is in mock mode, your file stays in this browser."
          : "Attach a file, drop it on the box, or paste a link to it. Up to 4 a message.",
      target: ['[data-tour="attach"]'],
    },
    {
      title: "Choose when it runs",
      text: "Guided shows you the plan and the price, then waits for your go-ahead. Auto makes it straight away.",
      target: ['[data-tour="mode"]'],
    },
    {
      title: "Not sure what to type?",
      text: "Pick one of these. It fills the box, and nothing runs until you send it.",
      target: ['[data-tour="starters"]'],
    },
    {
      title: "Come back to any chat",
      text: "Past chats are listed here with what they made and what they cost. Select one to carry on where you stopped.",
      target: ['[data-tour="chats"]', '[data-tour="menu"]'],
    },
    {
      title: "Keep your brand consistent",
      text: "Save a brand name, rules and words to avoid. They are added to every Guided message.",
      target: ['[data-tour="brand"]', '[data-tour="menu"]'],
    },
    mode === "mock"
      ? {
          title: "What is real here today",
          text: "This site is in mock mode: the agent's steps are replayed from examples and the pictures are placeholders. Nothing is generated and nothing is charged.",
          target: ['[data-tour="mock"]', '[data-tour="menu"]'],
        }
      : {
          title: "Spending is limited",
          text: "A run can cost $0.25 at most, and you have 5 runs a day.",
        },
  ];
}

/** The example chat: what happens after you press Send. */
export const DEMO_STEPS: TourStep[] = [
  {
    title: "Watch the agent work",
    text: "This line says what the agent is doing now, and how long it took. Select it to see each step.",
    target: ['[data-kind="activity"]'],
  },
  {
    title: "Get the result in the chat",
    text: "Select the picture to open it full size. Download it, or use it in your next message to change it or turn it into a video.",
    target: ['[data-kind="image"] figcaption'],
  },
  {
    title: "Compare takes",
    text: "On Pollo you can make the same picture up to 3 times. Keep the best one and the others fade back.",
    target: ['[data-kind="takes"]'],
  },
  {
    title: "Approve the plan first",
    text: "In Guided, the agent stops here. Read each step and the price, then run it on fal, or switch to Pollo to edit the prompt, model and shape.",
    target: ['section[data-kind="shot"]'],
  },
];
