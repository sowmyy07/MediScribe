// Shared database connection pool.
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// DB_POOL_MAX keeps within free hosted database limits (the live-updates listener uses one more).
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX) || 10 });

export const db = drizzle(pool, { schema });
export { pool };
