import { useRef } from "react";

/**
 * True once a run has been seen in this chat while it is on screen, and stays true after the run
 * ends: a run's results usually arrive in the same update that finishes it. Opening another chat
 * resets it. A new chat that gets its id mid-run keeps it. The first render of another chat still
 * carries the previous chat's status, so that status never seeds the new one.
 */
export function useRanHere(chatId: string | undefined, running: boolean): boolean {
  const seen = useRef({ chatId, ran: running });
  if (seen.current.chatId !== chatId) {
    const named = seen.current.chatId === undefined; // the new chat just got its id
    seen.current = { chatId, ran: named && (seen.current.ran || running) };
  }
  else if (running) seen.current.ran = true;
  return seen.current.ran;
}
