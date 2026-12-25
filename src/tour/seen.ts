/** Which logins have had the tour in this browser, so it opens by itself only once. */
const KEY = "ca_tour_v1";

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export const tourSeen = (login: string) => read().includes(login);

export function markTourSeen(login: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...read(), login])]));
  } catch {
    // Storage blocked: the tour may open again next time.
  }
}
