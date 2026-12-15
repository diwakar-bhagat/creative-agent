import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { DemoChat } from "../demo/DemoChat";
import { ChatScreen } from "./ChatScreen";
import { InviteGate } from "./InviteGate";

/** Checks the invite session once; without one, the invite gate. */
function Guarded() {
  const [state, setState] = useState<{ ok: boolean | null; mode?: "live" | "mock" }>({ ok: null });
  useEffect(() => {
    let live = true;
    fetch("/api/session")
      .then(async (r) => {
        if (!live) return;
        if (r.status === 401) return setState({ ok: false });
        const b = (await r.json().catch(() => ({}))) as { mode?: "live" | "mock" };
        setState({ ok: true, mode: b.mode });
      })
      .catch(() => live && setState({ ok: true }));
    return () => {
      live = false;
    };
  }, []);
  if (state.ok === false) return <Navigate to="/invite" replace />;
  if (state.ok === null) return <div className="h-dvh" aria-busy="true" />;
  return <ChatScreen mode={state.mode} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/invite" element={<InviteGate />} />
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
