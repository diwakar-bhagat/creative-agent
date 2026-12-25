/**
 * The Postgres database (Neon): accounts and daily counts. Server only: reads DATABASE_URL.
 * The tables are made on first use, so a new database needs no setup step.
 */
import { neon } from "@neondatabase/serverless";

export type Db = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

const TABLES = [
  "create table if not exists accounts (login text primary key, hash text not null, created_at timestamptz not null default now())",
  "create table if not exists daily_use (day date not null, key text not null, n integer not null, primary key (day, key))",
];

/** undefined: not looked up yet. null: there is no database. */
let raw: Db | null | undefined;
let ready: Promise<void> | null = null;

/** Tests only. */
export function setDb(d: Db | null): void {
  raw = d;
  ready = null;
}

function client(): Db | null {
  if (raw === undefined) {
    const url = process.env.DATABASE_URL;
    if (!url) return null;
    const sql = neon(url);
    raw = async (text, params) => (await sql.query(text, params)) as Record<string, unknown>[];
  }
  return raw;
}

export const dbReady = () => client() !== null;

export async function query(text: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const db = client();
  if (!db) throw new Error("no database");
  ready ??= (async () => {
    for (const t of TABLES) await db(t, []);
  })();
  try {
    await ready;
  } catch (e) {
    ready = null; // Try again on the next request.
    throw e;
  }
  return db(text, params);
}
