/**
 * MySQL Connection Pool & Transaction Helper for ZyroChat
 * Uses mysql2/promise with UTC timezone, parameterized queries, and graceful fallback detection.
 */

const mysql = require("mysql2/promise");

let pool = null;
let mysqlAvailable = false;
let mysqlServerVersion = null;
let lastMysqlError = null;
let lastMysqlErrorCode = null;
let lastReconnectAttemptAt = 0;
let activeInitPromise = null;

function getMissingEnvVars() {
  const required = ["MYSQL_HOST", "MYSQL_DATABASE", "MYSQL_USER"];
  return required.filter((k) => !process.env[k] || !String(process.env[k]).trim());
}

function isMysqlConfigured() {
  return getMissingEnvVars().length === 0;
}

async function initMysql() {
  const missing = getMissingEnvVars();
  if (missing.length > 0) {
    mysqlAvailable = false;
    lastMysqlErrorCode = "MISSING_ENV_VARS";
    lastMysqlError = `Missing required environment variables in backend/.env: ${missing.join(", ")}`;
    console.warn(`[MySQL] ${lastMysqlError}`);
    return false;
  }

  if (pool && mysqlAvailable) return true;
  if (activeInitPromise) return activeInitPromise;

  lastReconnectAttemptAt = Date.now();
  activeInitPromise = (async () => {
    try {
      if (pool) {
        try {
          await pool.end();
        } catch {
          // ignore cleanup error
        }
        pool = null;
      }
      pool = mysql.createPool({
        host: process.env.MYSQL_HOST,
        port: Number(process.env.MYSQL_PORT || 3306),
        user: process.env.MYSQL_USER,
        password: process.env.MYSQL_PASSWORD || "",
        database: process.env.MYSQL_DATABASE,
        waitForConnections: true,
        connectionLimit: Number(process.env.MYSQL_POOL_SIZE || 10),
        queueLimit: 0,
        connectTimeout: Number(process.env.MYSQL_CONNECT_TIMEOUT_MS || 10000),
        timezone: "Z", // Store and retrieve UTC timestamps consistently
        charset: "utf8mb4",
        multipleStatements: false,
      });

      const conn = await pool.getConnection();
      await conn.ping();
      await conn.execute("SELECT 1");
      try {
        const [vRows] = await conn.execute("SELECT VERSION() AS version");
        mysqlServerVersion = vRows?.[0]?.version || null;
      } catch {
        mysqlServerVersion = null;
      }
      conn.release();
      mysqlAvailable = true;
      lastMysqlError = null;
      lastMysqlErrorCode = null;
      console.log(`[MySQL] Connected to ${process.env.MYSQL_HOST}:${process.env.MYSQL_PORT || 3306}/${process.env.MYSQL_DATABASE} (v${mysqlServerVersion || "unknown"})`);
      return true;
    } catch (err) {
      mysqlAvailable = false;
      mysqlServerVersion = null;
      lastMysqlErrorCode = err?.code || "MYSQL_CONNECT_ERROR";
      lastMysqlError = err?.message || "Unknown MySQL connection error";
      console.error(`[MySQL] Connection failed [${lastMysqlErrorCode}]: ${lastMysqlError}`);
      return false;
    } finally {
      activeInitPromise = null;
    }
  })();

  return activeInitPromise;
}

async function ensureMysqlConnection() {
  if (pool && mysqlAvailable) return true;
  if (!isMysqlConfigured()) return false;
  if (activeInitPromise) return activeInitPromise;
  if (Date.now() - lastReconnectAttemptAt < 3000) return false;
  return initMysql();
}

function isMysqlReady() {
  return Boolean(pool && mysqlAvailable);
}

function isStrictMysqlMode() {
  return process.env.DB_STRICT === "true" || isMysqlConfigured();
}

function assertMysqlAvailable() {
  if (isStrictMysqlMode() && !isMysqlReady()) {
    const err = new Error("Database server is unavailable. Please start MySQL in XAMPP and try again.");
    err.statusCode = 503;
    err.code = "DB_UNAVAILABLE";
    throw err;
  }
}

async function query(sql, params = []) {
  if (!pool) {
    throw new Error("MySQL pool is not initialized");
  }
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function withTransaction(callback) {
  if (!pool) {
    throw new Error("MySQL pool is not initialized");
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

function getDiagnostics() {
  return {
    configured: isMysqlConfigured(),
    connected: isMysqlReady(),
    strictMode: isStrictMysqlMode(),
    missingEnvVars: getMissingEnvVars(),
    database: process.env.MYSQL_DATABASE || null,
    host: process.env.MYSQL_HOST || null,
    port: Number(process.env.MYSQL_PORT || 3306),
    serverVersion: mysqlServerVersion,
    errorCode: lastMysqlErrorCode,
    lastError: lastMysqlError,
  };
}

module.exports = {
  isMysqlConfigured,
  initMysql,
  ensureMysqlConnection,
  isMysqlReady,
  isStrictMysqlMode,
  assertMysqlAvailable,
  getDiagnostics,
  query,
  withTransaction,
  getPool: () => pool,
};
