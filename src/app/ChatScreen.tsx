import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useChat } from "../chat/useChat";
import { Composer, type ComposerHandle } from "../composer/Composer";
import { StarterPrompts } from "../composer/StarterPrompts";
import { HistoryRail } from "../rail/HistoryRail";
import { ApprovalCard } from "../thread/ApprovalCard";
import { QuestionCard } from "../thread/QuestionCard";
import { Thread } from "../thread/Thread";

export const MISSING_CHAT = "That chat isn't in this browser.";

/** Rail + thread + composer for one chat (or a new one at /). */
export function ChatScreen({ mode }: { mode?: "live" | "mock" }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const composer = useRef<ComposerHandle>(null);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<string | null>((location.state as { toast?: string } | null)?.toast ?? null);

  const chat = useChat(id, {
    onCreated: (newId) => navigate(`/c/${newId}`, { replace: !id }),
    onUnauthorized: () => navigate("/invite", { replace: true }),
    onMissing: () => navigate("/", { replace: true, state: { toast: MISSING_CHAT } }),
  });

  useEffect(() => {
    const t = (location.state as { toast?: string } | null)?.toast;
    if (t) setToast(t);
  }, [location.state]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const uploadContext = useCallback(() => chat.ensureChat(), [chat.ensureChat]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = chat.items.length === 0 && !chat.loading;
  const rail = (onNavigate?: () => void) => <HistoryRail activeId={id} spentUsd={chat.spentUsd} mode={mode} onNavigate={onNavigate} />;

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-[260px] shrink-0 border-r border-rule md:block">{rail()}</aside>

      <main className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-rule px-2 md:hidden">
          <Dialog.Root open={drawer} onOpenChange={setDrawer}>
            <Dialog.Trigger asChild>
              <button type="button" className="press inline-flex min-h-11 items-center gap-2 rounded-[8px] px-3 text-[14px]">
                <svg aria-hidden width="14" height="14" viewBox="0 0 14 14">
                  <path d="M1.5 3.5h11M1.5 7h11M1.5 10.5h11" stroke="currentColor" strokeWidth="1.4" />
                </svg>
                Chats
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fade-in fixed inset-0 z-40 bg-black/40" />
              <Dialog.Content className="drawer fixed inset-y-0 left-0 z-50 w-[min(300px,85vw)] border-r border-rule bg-bg outline-none">
                <Dialog.Title className="sr-only">Chats</Dialog.Title>
                {rail(() => setDrawer(false))}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <button type="button" onClick={() => navigate("/")} className="press inline-flex min-h-11 items-center rounded-[8px] px-3 text-[14px] text-muted">
            New chat
          </button>
        </header>

        {toast && (
          <div role="status" className="fade-in absolute top-14 left-1/2 z-30 -translate-x-1/2 rounded-[8px] border border-rule bg-bg px-3 py-2 text-[14px] md:top-4">
            {toast}
          </div>
        )}

        {empty ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-[720px] flex-col justify-end gap-4 px-4 pt-10 pb-4 sm:px-6">
              <div className="flex flex-col gap-1">
                <h1 className="text-[20px] leading-tight font-medium">What should we make?</h1>
                <p className="text-muted">Describe an image or a short video in plain words, or start from one of these.</p>
              </div>
              <StarterPrompts
                onPick={(s) => {
                  composer.current?.fill(s.text);
                  if (s.needsPhoto) composer.current?.openPicker();
                }}
              />
            </div>
          </div>
        ) : (
          <Thread
            items={chat.items}
            onUseInNext={(r) => composer.current?.addArtifact(r)}
            onAction={(a) => (a === "retry" ? void chat.retry() : a === "new-chat" ? navigate("/") : undefined)}
            renderInput={(item) =>
              item.kind === "question" ? <QuestionCard item={item} onAnswer={chat.answer} /> : <ApprovalCard item={item} onAnswer={chat.answer} />
            }
          />
        )}

        <div className="mx-auto w-full max-w-[720px] px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          <Composer ref={composer} status={chat.status} onSend={(t, a) => void chat.send(t, a)} onStop={() => void chat.stop()} uploadContext={uploadContext} />
        </div>
      </main>
    </div>
  );
}
