/**
 * Whose data this tab is using. Everything a person saves in this browser (chat list, thread
 * copies, brand kit) is kept per login, so signing in as someone else never shows it.
 */
let suffix = "";

/** Null when signed out, or before the server has said who is signed in. */
export function setAccount(login: string | null): void {
  suffix = login ? `:${login}` : "";
}

export const accountKey = (base: string): string => base + suffix;
