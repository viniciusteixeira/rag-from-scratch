import fs from "node:fs/promises";
import { Pool } from "pg";

export function createPool(connectionString: string, max: number): Pool {
  return new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000
  });
}

/** Applies the idempotent schema (CREATE ... IF NOT EXISTS) at startup. */
export async function applySchema(pool: Pool, schemaPath: string): Promise<void> {
  const sql = await fs.readFile(schemaPath, "utf8");
  await pool.query(sql);
}
