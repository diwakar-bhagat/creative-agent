/** Counts how often something was used today. In one statement, so a burst can't slip past the limit. */
import { createHmac } from "node:crypto";
import { today } from "./auth.js";
import { query } from "./db.js";

/** Takes one of today's `max`. Gives the new count, or null when none are left. */
export async function take(key: string, max: number): Promise<number | null> {
  const rows = await query(
    "insert into daily_use (day, key, n) values ($1, $2, 1) on conflict (day, key) do update set n = daily_use.n + 1 where daily_use.n < $3 returning n",
    [today(), key, max],
  );
  return rows[0] ? Number(rows[0].n) : null;
}

/** Puts one back, for when nothing was made. */
export async function giveBack(key: string): Promise<void> {
  await query("update daily_use set n = greatest(n - 1, 0) where day = $1 and key = $2", [today(), key]);
}

export async function used(key: string): Promise<number> {
  const rows = await query("select n from daily_use where day = $1 and key = $2", [today(), key]);
  return Number(rows[0]?.n ?? 0);
}

/** An address as a keyed hash, so the database never holds the address itself. */
export function addressKey(req: Request): string {
  // Vercel sets this header itself, so a visitor can't choose it there.
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  return hashKey(`address:${address}`);
}

/** Tells two values apart in the counts without storing either. */
export const hashKey = (value: string) => createHmac("sha256", process.env.SESSION_SECRET ?? "").update(value).digest("base64url").slice(0, 22);
