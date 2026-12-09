// Shared database connection pool.
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// DB_POOL_MAX keeps within free hosted database limits (the live-updates listener uses one more).
// Idle connections stay open for 5 minutes: opening a new secure connection to a hosted database
// costs several round trips, which made the first click after a pause slow.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis: 5 * 60_000,
  keepAlive: true,
});

export const db = drizzle(pool, { schema });
export { pool };
