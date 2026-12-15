import { Link } from "react-router-dom";
import { Thread } from "../thread/Thread";
import { headerLink, PageHeader } from "../ui/PageHeader";
import { DEMO_IS_RECORDED_LIVE, DEMO_ITEMS } from "./demo-chat";

/** A read-only example for anyone without an invite code. Nothing here calls fal. */
export function DemoChat() {
  return (
    <div className="flex h-dvh flex-col">
      <PageHeader
        className="mx-auto w-full max-w-[720px] px-4 sm:px-6"
        action={
          <Link to="/invite" className={headerLink}>
            I have an invite code
          </Link>
        }
      />
      <p className="type-label mx-auto w-full max-w-[720px] px-4 pt-1 sm:px-6">
        A recorded example. Nothing here runs live.
        {!DEMO_IS_RECORDED_LIVE && " The media are placeholders until a live run is recorded."}
      </p>
      <Thread items={DEMO_ITEMS} onUseInNext={() => {}} onAction={() => {}} follow={false} />
    </div>
  );
}
