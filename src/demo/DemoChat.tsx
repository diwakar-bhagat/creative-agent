import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ShotCard } from "../thread/ShotCard";
import { Thread } from "../thread/Thread";
import { DEMO_STEPS } from "../tour/steps";
import { Tour } from "../tour/Tour";
import { headerLink, PageHeader } from "../ui/PageHeader";
import { Toast } from "../ui/Toast";
import type { ThreadItem } from "../shared/types";
import { DEMO_ITEMS } from "./demo-chat";

const EXAMPLE_ONLY = "Example only: nothing was sent or charged.";

/** A read-only example for anyone, signed in or not. Nothing here calls fal or Pollo. */
export function DemoChat() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [tour, setTour] = useState(params.get("tour") === "1");
  const [kept, setKept] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const closeTour = () => {
    setTour(false);
    if (params.has("tour")) setParams({}, { replace: true });
  };
  const notHere = async () => setToast(EXAMPLE_ONLY);
  const items = kept
    ? DEMO_ITEMS.map((i): ThreadItem => ("take" in i && i.take ? { ...i, take: { ...i.take, kept: i.take.taskId === kept } } : i))
    : DEMO_ITEMS;

  return (
    <div className="relative flex h-dvh flex-col">
      <PageHeader
        className="mx-auto w-full max-w-[720px] px-4 sm:px-6"
        action={
          <span className="flex items-center gap-3 sm:gap-4">
            <button type="button" onClick={() => setTour(true)} className={headerLink}>
              Explain<span className="max-[379px]:hidden">&nbsp;this chat</span>
            </button>
            <Link to="/login" className={headerLink}>
              Sign in
            </Link>
          </span>
        }
      />
      <p className="type-label mx-auto w-full max-w-[720px] px-4 pt-1 sm:px-6">
        An example chat. Nothing here runs live. The pictures and the video are placeholders.
      </p>
      <Toast text={toast} />
      <Thread
        items={items}
        onUseInNext={() => setToast("In a real chat, this goes into your next message.")}
        onAction={() => {}}
        follow={false}
        onKeep={setKept}
        renderInput={(item) => (item.kind === "shot" ? <ShotCard item={item} onRunFal={notHere} onRunPollo={notHere} onCancel={notHere} /> : null)}
      />
      {tour && (
        <Tour
          steps={DEMO_STEPS}
          onClose={closeTour}
          finish={{
            label: "Start a chat",
            onClick: () => {
              closeTour();
              navigate("/");
            },
          }}
        />
      )}
    </div>
  );
}
