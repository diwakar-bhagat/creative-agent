import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";
import { DemoChat } from "../demo/DemoChat";
import { ChatScreen } from "./ChatScreen";
import { setAccount } from "../chat/account";
import { Button } from "../ui/Button";
import { Landing } from "../landing/Landing";
import { Login } from "./Login";

type Who = { is: "checking" } | { is: "out" } | { is: "unknown" } | { is: "in"; mode?: "live" | "mock"; login?: string; free?: boolean };

/** Asks the server who is signed in. No chat is shown until it has answered. */
function Guarded() {
  const [who, setWho] = useState<Who>({ is: "checking" });
  const [attempt, setAttempt] = useState(0);
  const { id } = useParams();
  useEffect(() => {
    let live = true;
    setAccount(null);
    fetch("/api/session")
      .then(async (r) => {
        if (!live) return;
        if (r.status === 401) return setWho({ is: "out" });
        if (!r.ok) throw new Error(String(r.status));
        const b = (await r.json()) as { mode?: "live" | "mock"; login?: string; free?: boolean };
        if (!live) return;
        // Before anything reads saved data: each login has its own.
        setAccount(b.login ?? null);
        setWho({ is: "in", mode: b.mode, login: b.login, free: b.free });
      })
      .catch(() => live && setWho({ is: "unknown" }));
    return () => {
      live = false;
    };
  }, [attempt]);
  // Home is open to anyone; a chat needs its owner.
  if (who.is === "out") return id ? <Navigate to="/login" replace /> : <Landing onEnter={() => setAttempt((n) => n + 1)} />;
  if (who.is === "checking") return <div className="h-dvh" aria-busy="true" />;
  if (who.is === "unknown") {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert" className="max-w-[36ch] text-[16px] leading-6">
          Unable to reach the server. Check your connection and try again.
        </p>
        <Button
          tone="primary"
          onClick={() => {
            setWho({ is: "checking" });
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </main>
    );
  }
  return <ChatScreen mode={who.mode} login={who.login} free={who.free} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* Links from before logins existed. */}
      <Route path="/invite" element={<Navigate to="/login" replace />} />
      <Route path="/try" element={<Landing />} />
      <Route path="/demo" element={<DemoChat />} />
      <Route path="/c/:id" element={<Guarded />} />
      <Route path="/" element={<Guarded />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
