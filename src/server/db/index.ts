import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL manquant");

const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

// prepare:false : compatible avec le pooler (PgBouncer) de Neon.
const sql = globalForDb.sql ?? postgres(url, { max: 10, prepare: false, idle_timeout: 60, connect_timeout: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.sql = sql;

export const db = drizzle(sql, { schema });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema };
