const fs = require("fs/promises");
const path = require("path");
const { Pool } = require("pg");

require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });

function criarConfigPool() {
  if (process.env.DATABASE_URL) {
    return {
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.PG_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    };
  }

  return {
    host: process.env.POSTGRES_HOST || "localhost",
    port: Number(process.env.POSTGRES_PORT || 5435),
    database: process.env.POSTGRES_DB || "rag_db",
    user: process.env.POSTGRES_USER || "rag",
    password: process.env.POSTGRES_PASSWORD || "rag",
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000
  };
}

let pool = null;

function getPool() {
  if (!pool) {
    pool = new Pool(criarConfigPool());
  }
  return pool;
}

function formatarVector(embedding) {
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error("Embedding inválido para conversão pgvector");
  }
  return `[${embedding.join(",")}]`;
}

async function aplicarSchema() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const sql = await fs.readFile(schemaPath, "utf8");
  const client = await getPool().connect();
  try {
    await client.query(sql);
  } finally {
    client.release();
  }
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getPool,
  formatarVector,
  aplicarSchema,
  closePool
};
