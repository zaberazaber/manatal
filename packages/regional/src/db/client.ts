/**
 * Regional Store database client (Drizzle ORM over PostgreSQL).
 *
 * Each Regional Plane instance connects to its own PostgreSQL database.
 * The connection URL is provided via the REGIONAL_DATABASE_URL environment
 * variable, which should point to the database for this specific region.
 *
 * Usage:
 *   import { db } from "@ats/regional/db/client";
 *   const jobs = await db.select().from(jobs).where(eq(jobs.accountId, accountId));
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

function getDatabaseUrl(): string {
  const url = process.env["REGIONAL_DATABASE_URL"];
  if (!url) {
    throw new Error("REGIONAL_DATABASE_URL environment variable is not set.");
  }
  return url;
}

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb(): ReturnType<typeof drizzle<typeof schema>> {
  if (!_db) {
    const sql = postgres(getDatabaseUrl(), { max: 20 });
    _db = drizzle(sql, { schema });
  }
  return _db;
}

export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get(_target, prop) {
    return (getDb() as unknown as Record<string | symbol, unknown>)[prop];
  },
});
