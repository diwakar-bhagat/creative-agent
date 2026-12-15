import { Link } from "react-router-dom";
import { Thread } from "../thread/Thread";
import { DEMO_IS_RECORDED_LIVE, DEMO_ITEMS } from "./demo-chat";

/** A read-only example for anyone without an invite code. Nothing here calls fal. */
export function DemoChat() {
  return (
    <div className="flex h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-[720px] items-center justify-between gap-3 px-4 pt-5 sm:px-6">
        <span className="font-medium">Creative agent</span>
        <Link to="/invite" className="inline-flex min-h-11 items-center text-[14px] text-muted underline-offset-2 hover:text-fg hover:underline sm:min-h-9">
          I have an invite code
        </Link>
      </header>
      <p className="mx-auto w-full max-w-[720px] px-4 pt-3 font-mono text-[13px] text-muted sm:px-6">
        A recorded example. Nothing here runs live.
        {!DEMO_IS_RECORDED_LIVE && " The media are placeholders until a live run is recorded."}
      </p>
      <Thread items={DEMO_ITEMS} onUseInNext={() => {}} onAction={() => {}} follow={false} />
    </div>
  );
}
