import { useRef } from "react";

/**
 * True once a run has been seen in this chat while it is on screen, and stays true after the run
 * ends: a run's results usually arrive in the same update that finishes it. Opening another chat
 * resets it, unless that chat is running (a new chat gets its id mid-run).
 */
export function useRanHere(chatId: string | undefined, running: boolean): boolean {
  const seen = useRef({ chatId, ran: running });
  if (seen.current.chatId !== chatId) seen.current = { chatId, ran: running };
  else if (running) seen.current.ran = true;
  return seen.current.ran;
}
