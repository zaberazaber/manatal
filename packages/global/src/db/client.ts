/**
 * Global Store database client (Drizzle ORM over PostgreSQL).
 *
 * Usage:
 *   import { db } from "@ats/global/db/client";
 *   const user = await db.select().from(users).where(eq(users.email, email));
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

/**
 * Reads DATABASE_URL from the environment (required at runtime).
 * For local dev, set DATABASE_URL in a .env file or shell environment.
 */
function getDatabaseUrl(): string {
  const url = process.env["DATABASE_URL"];
  if (!url) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }
  return url;
}

// Lazily-initialized connection pool so the module can be imported
// without an active database during type-checking.
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb(): ReturnType<typeof drizzle<typeof schema>> {
  if (!_db) {
    const sql = postgres(getDatabaseUrl(), { max: 10 });
    _db = drizzle(sql, { schema });
  }
  return _db;
}

/**
 * Named export for convenience in service code.
 * Call `getDb()` in contexts where the DB connection must be deferred.
 */
export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get(_target, prop) {
    return (getDb() as unknown as Record<string | symbol, unknown>)[prop];
  },
});
