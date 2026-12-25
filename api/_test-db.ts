/** Tests only: a real Postgres in memory, so the SQL itself is tested. */
import { PGlite } from "@electric-sql/pglite";
import { setDb, type Db } from "./_lib/db.js";

const pg = new PGlite();
export const db: Db = async (text, params) => (await pg.query<Record<string, unknown>>(text, params)).rows;
export const startDb = () => pg.waitReady;
export const stopDb = () => pg.close();
/** An empty database, as a new one is. */
export async function freshDb(): Promise<void> {
  await pg.exec("drop table if exists accounts; drop table if exists daily_use;");
  setDb(db);
}
