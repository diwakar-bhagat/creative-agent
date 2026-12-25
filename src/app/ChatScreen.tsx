import * as Dialog from "@radix-ui/react-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useChat } from "../chat/useChat";
import { PolloError, polloErrorText, usePolloRuns, withPollo } from "../chat/usePolloRuns";
import { useRanHere } from "../chat/useRanHere";
import { Composer, type ComposerHandle } from "../composer/Composer";
import { StarterPrompts } from "../composer/StarterPrompts";
import { HistoryRail } from "../rail/HistoryRail";
import { ApprovalCard } from "../thread/ApprovalCard";
import { QuestionCard } from "../thread/QuestionCard";
import { ShotCard } from "../thread/ShotCard";
import { Thread } from "../thread/Thread";
import { clearKept, readKept, toFile, type Kept } from "../landing/kept";
import { KeptPicture } from "../landing/KeptPicture";
import { setAccount } from "../chat/account";
import { markTourSeen, tourSeen } from "../tour/seen";
import { homeSteps } from "../tour/steps";
import { Tour } from "../tour/Tour";
import { Toast } from "../ui/Toast";
import { useBuildUp } from "../ui/useBuildUp";
import { brandLine, useBrand } from "../chat/brand";
import { useShown } from "../ui/useShown";

export const SAVED_COPY = "Opened the copy saved in this browser.";
export const MISSING_CHAT = "That chat isn't in this browser.";

/** Rail + thread + composer for one chat (or a new one at /). */
export function ChatScreen({ mode, login, free }: { mode?: "live" | "mock"; login?: string; free?: boolean }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const composer = useRef<ComposerHandle>(null);
  const composerBox = useRef<HTMLDivElement>(null);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<string | null>((location.state as { toast?: string } | null)?.toast ?? null);

  const pollo = usePolloRuns(id);
  const brand = useBrand();
  const chat = useChat(id, {
    onCreated: (newId) => navigate(`/c/${newId}`, { replace: !id }),
    onUnauthorized: () => navigate("/login", { replace: true }),
    onMissing: () => navigate("/", { replace: true, state: { toast: MISSING_CHAT } }),
    onSavedCopy: () => setToast(SAVED_COPY),
    extra: { items: pollo.media, spentUsd: pollo.spentUsd },
  });
  const items = useMemo(() => withPollo(chat.items, pollo.items), [chat.items, pollo.items]);

  useEffect(() => {
    const t = (location.state as { toast?: string } | null)?.toast;
    if (t) setToast(t);
  }, [location.state]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const uploadContext = useCallback(() => chat.ensureChat(), [chat.ensureChat]); // oxlint-disable-line react-hooks/exhaustive-deps -- chat is a new object every render
  const empty = chat.items.length === 0 && !chat.loading;
  const ranHere = useRanHere(id, chat.status === "running") || pollo.live;
  useBuildUp(composerBox, empty, { variant: "generation", onceKey: "built-up" });

  // From the home page: a picture waits here to be used; words go straight into the box.
  const [kept, setKept] = useState<Kept | null>(() => (id ? null : readKept()));
  const dropKept = () => {
    clearKept();
    setKept(null);
  };
  useEffect(() => {
    if (!kept || kept.image) return;
    composer.current?.fill(kept.prompt);
    dropKept();
  }, [kept]);

  // Opens by itself once per login, on the empty screen it explains.
  const [tour, setTour] = useState(() => !id && !!login && !tourSeen(login) && !readKept()?.image);
  const closeTour = () => {
    if (login) markTourSeen(login);
    setTour(false);
  };
  async function signOut() {
    try {
      chat.disconnect();
      await pollo.settled();
      const r = await fetch("/api/session", { method: "DELETE" });
      if (!r.ok) throw new Error(String(r.status));
      setAccount(null);
      navigate("/login", { replace: true });
    } catch {
      setToast("Unable to sign out. Check your connection and try again.");
    }
  }
  const rail = (onNavigate?: () => void) => (
    <HistoryRail
      activeId={id}
      mode={mode}
      onNavigate={onNavigate}
      login={login}
      free={free}
      onTour={() => {
        if (id) navigate("/");
        setTour(true);
      }}
      onSignOut={login ? () => void signOut() : undefined}
    />
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-[260px] shrink-0 border-r border-rule md:block">{rail()}</aside>

      <main className={`relative flex min-w-0 flex-1 flex-col ${empty ? "overflow-y-auto" : ""}`}>
        <header className="flex items-center justify-between gap-2 border-b border-rule px-2 md:hidden">
          <Dialog.Root open={drawer} onOpenChange={setDrawer}>
            <Dialog.Trigger asChild>
              <button type="button" data-tour="menu" className="press inline-flex min-h-11 items-center gap-2 rounded-[8px] px-3 text-[14px]">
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

        <Toast text={toast} />
        {tour && empty && (
          <Tour
            steps={homeSteps(mode)}
            onClose={closeTour}
            finish={{
              label: "See an example chat",
              onClick: () => {
                closeTour();
                navigate("/demo?tour=1");
              },
            }}
          />
        )}

        {/* New chat: a centred hero, heading above the box and starters below it. The composer
            keeps the same place among main's children in both layouts, so it never remounts. */}
        {empty ? (
          <div className="flex flex-1 flex-col justify-end px-4 pt-12 pb-6 sm:px-6">
            {kept?.image ? (
              <KeptPicture
                prompt={kept.prompt}
                image={kept.image}
                onUse={() => {
                  composer.current?.addFiles([toFile(kept.image!)]);
                  dropKept();
                }}
                onClose={dropKept}
              />
            ) : (
              <EmptyHeading />
            )}
          </div>
        ) : chat.loading ? (
          // Thread mounts once the chat has loaded, so what it loaded counts as already there.
          <div className="flex-1" />
        ) : (
          <Thread
            items={items}
            live={ranHere}
            onUseInNext={(r) => composer.current?.addArtifact(r)}
            onAction={(a) => (a === "retry" ? void chat.retry() : a === "new-chat" ? navigate("/") : undefined)}
            onKeep={pollo.keep}
            onNewAspect={(taskId, aspect) =>
              void pollo.newAspect(taskId, aspect).catch((e) => setToast(polloErrorText(e instanceof PolloError ? e.code : "upstream")))
            }
            renderInput={(item) =>
              item.kind === "question" ? (
                <QuestionCard item={item} onAnswer={chat.answer} />
              ) : item.kind === "shot" ? (
                <ShotCard
                  item={item}
                  onRunFal={(s) => chat.answer(s, { kind: "approval", decision: "approve" }, `fal-${s.inputRequestId}`)}
                  onCancel={(s) => chat.answer(s, { kind: "approval", decision: "reject" }, `cancel-${s.inputRequestId}`)}
                  pollo={pollo.has(item)}
                  brand={brandLine(brand)}
                  onRunPollo={async (s, shots, layout) => {
                    // Pollo first: if it refuses, fal's plan is still there to run.
                    try {
                      await pollo.start(s, shots, { layout });
                    } catch (e) {
                      setToast(polloErrorText(e instanceof PolloError ? e.code : "upstream"));
                      throw e;
                    }
                    // Then tell fal not to make it. If that fails, the plan just waits unanswered.
                    await chat.answer(s, { kind: "approval", decision: "reject" }, `pollo-${s.inputRequestId}`).catch(() => {});
                  }}
                />
              ) : (
                <ApprovalCard item={item} onAnswer={chat.answer} />
              )
            }
          />
        )}

        <div
          ref={composerBox}
          className={`mx-auto w-full px-3 sm:px-6 ${empty ? "max-w-[600px]" : "max-w-[720px] pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-5"}`}
        >
          <Composer
            ref={composer}
            status={chat.status}
            glow={empty}
            onSend={(t, a, mode) => void chat.send(t, a, { guided: mode === "guided", brand: brandLine(brand) })}
            onStop={() => void chat.stop()}
            uploadContext={uploadContext}
          />
        </div>

        {empty && (
          <div className="mx-auto w-full max-w-[600px] flex-1 px-3 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
            <StarterPrompts
              onPick={(s) => {
                composer.current?.fill(s.text);
                if (s.needsPhoto) composer.current?.openPicker();
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}

/** The empty chat's heading and line, rising in one after the other (transitions.dev texts reveal). */
function EmptyHeading() {
  const shown = useShown();
  return (
    <div className={`t-stagger mx-auto flex max-w-[560px] flex-col items-center gap-3 text-center ${shown ? "is-shown" : ""}`}>
      <h1 className="t-stagger-line type-display">What should we make?</h1>
      <p className="t-stagger-line t-stagger-line--2 text-[16px] text-muted">Describe an image or a short video in plain words, or start from one of these.</p>
    </div>
  );
}
