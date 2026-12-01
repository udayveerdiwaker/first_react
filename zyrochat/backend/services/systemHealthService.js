/**
 * Real-Time Infrastructure Health Service for ZyroChat
 * - Never fakes Healthy status or mistakes JSON fallback for MySQL
 * - Performs real MySQL SELECT 1 + database + required tables verification
 * - Caches external HTTP checks (AI Provider, Web Search) for 60s to avoid spam
 * - Never exposes passwords, API keys, or sensitive internal stack traces
 */

const fs = require("fs");
const path = require("path");
const mysqlPool = require("../db/mysqlPool");
const db = require("../db");
const jobQueue = require("./jobQueue");

const REQUIRED_MYSQL_TABLES = [
  "users",
  "user_sessions",
  "email_verification_tokens",
  "conversations",
  "messages",
  "image_generations",
  "uploaded_files",
  "user_preferences",
  "app_records",
];

const externalCheckCache = {
  aiProvider: { ts: 0, result: null },
  webSearch: { ts: 0, result: null },
};
const EXTERNAL_CACHE_TTL_MS = 60_000;

async function checkDatabaseHealth() {
  if (!mysqlPool.isMysqlReady() && mysqlPool.isMysqlConfigured()) {
    await mysqlPool.ensureMysqlConnection();
  }
  const diag = mysqlPool.getDiagnostics();
  if (!diag.configured || !diag.connected) {
    return {
      status: "Disconnected",
      mysqlConnection: "Failed",
      databaseHealth: "Unhealthy",
      details: "MySQL connection not established.",
      configured: diag.configured,
      connected: false,
      strictMode: diag.strictMode,
      database: diag.database,
    };
  }

  try {
    const startMs = Date.now();
    const [pingRow] = await mysqlPool.query("SELECT 1 AS ok, DATABASE() AS db, VERSION() AS version");
    const responseTimeMs = Date.now() - startMs;
    if (!pingRow || Number(pingRow.ok) !== 1) {
      return {
        status: "Error",
        mysqlConnection: "Failed",
        databaseHealth: "Unhealthy",
        details: "MySQL ping query did not return expected result.",
        configured: true,
        connected: false,
        database: diag.database,
      };
    }

    const activeDb = pingRow.db || null;
    if (diag.database && activeDb !== diag.database) {
      return {
        status: "Degraded",
        mysqlConnection: "Connected",
        databaseHealth: "Degraded",
        details: `Connected to unexpected database '${activeDb}' (expected '${diag.database}').`,
        configured: true,
        connected: true,
        database: activeDb,
        serverVersion: pingRow.version || diag.serverVersion,
      };
    }

    const tableRows = await mysqlPool.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE()`
    );
    const existingTables = new Set(tableRows.map((r) => r.TABLE_NAME));
    const missingTables = REQUIRED_MYSQL_TABLES.filter((t) => !existingTables.has(t));

    if (missingTables.length > 0) {
      return {
        status: "Degraded",
        mysqlConnection: "Connected",
        databaseHealth: "Degraded",
        details: `Connected to MySQL '${activeDb}', missing required tables: ${missingTables.join(", ")}`,
        configured: true,
        connected: true,
        database: activeDb,
        tableCount: existingTables.size,
        missingTables,
        serverVersion: pingRow.version || diag.serverVersion,
      };
    }

    return {
      status: "Healthy",
      mysqlConnection: "Connected",
      databaseHealth: "Healthy",
      details: `Connected to MySQL '${activeDb}' (v${pingRow.version || "unknown"}) • ${existingTables.size} tables verified`,
      configured: true,
      connected: true,
      database: activeDb,
      tableCount: existingTables.size,
      responseTimeMs,
      serverVersion: pingRow.version || diag.serverVersion,
    };
  } catch (err) {
    console.error("[Health Check - MySQL Error]:", err.message);
    return {
      status: "Error",
      mysqlConnection: "Failed",
      databaseHealth: "Unhealthy",
      details: "MySQL query failed while verifying connection and schema.",
      configured: true,
      connected: false,
      database: diag.database,
    };
  }
}

async function checkAiProviderHealth() {
  const apiKey = process.env.OPENROUTER_API_KEY || process.env.VITE_OPENROUTER_API_KEY;
  if (!apiKey) {
    return { status: "Disconnected", details: "OpenRouter API key not configured." };
  }

  const now = Date.now();
  if (externalCheckCache.aiProvider.result && now - externalCheckCache.aiProvider.ts < EXTERNAL_CACHE_TTL_MS) {
    return externalCheckCache.aiProvider.result;
  }

  let result;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      result = { status: "Healthy", details: "OpenRouter API reachable and credentials verified." };
    } else if (res.status === 401 || res.status === 403) {
      result = { status: "Error", details: `OpenRouter API rejected credentials (HTTP ${res.status}).` };
    } else {
      result = { status: "Degraded", details: `OpenRouter API returned HTTP ${res.status}.` };
    }
  } catch {
    result = { status: "Disconnected", details: "OpenRouter API unreachable or timed out." };
  }

  externalCheckCache.aiProvider = { ts: now, result };
  return result;
}

async function checkWebSearchHealth() {
  const now = Date.now();
  if (externalCheckCache.webSearch.result && now - externalCheckCache.webSearch.ts < EXTERNAL_CACHE_TTL_MS) {
    return externalCheckCache.webSearch.result;
  }

  let result;
  try {
    const res = await fetch("https://api.duckduckgo.com/?q=zyrochat&format=json&no_redirect=1", {
      method: "GET",
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      result = { status: "Healthy", details: "Search provider endpoint reachable." };
    } else {
      result = { status: "Degraded", details: `Search provider returned HTTP ${res.status}.` };
    }
  } catch {
    result = { status: "Disconnected", details: "Search provider unreachable or offline." };
  }

  externalCheckCache.webSearch = { ts: now, result };
  return result;
}

function checkFileProcessingHealth() {
  let hasSharp = false;
  try {
    require.resolve("sharp");
    hasSharp = true;
  } catch {
    try {
      require.resolve("../../node_modules/sharp");
      hasSharp = true;
    } catch {
      hasSharp = false;
    }
  }

  let hasKnowledge = false;
  try {
    require("./knowledgeService");
    hasKnowledge = true;
  } catch {
    hasKnowledge = false;
  }

  if (!hasKnowledge) {
    return { status: "Error", details: "Document processing service failed to load." };
  }
  if (!hasSharp) {
    return { status: "Degraded", details: "Text chunking ready; optional sharp image processor unavailable." };
  }
  return { status: "Healthy", details: "Document extractors and sharp image processor verified." };
}

async function checkStorageHealth() {
  const uploadDir = path.join(__dirname, "..", "uploads");
  const probeFile = path.join(uploadDir, `.healthcheck-${process.pid}.tmp`);
  try {
    await fs.promises.mkdir(uploadDir, { recursive: true });
    await fs.promises.writeFile(probeFile, "ok", "utf8");
    const content = await fs.promises.readFile(probeFile, "utf8");
    await fs.promises.unlink(probeFile);
    if (content !== "ok") {
      return { status: "Error", details: "Storage read/write verification mismatch." };
    }
    return { status: "Healthy", details: "Upload & media storage directory read/write verified." };
  } catch (err) {
    console.error("[Health Check - Storage Error]:", err.message);
    return { status: "Error", details: "Upload & media storage directory is not writable." };
  }
}

function checkQueueHealth() {
  try {
    const jobs = jobQueue.listJobs() || [];
    const pending = jobs.filter((j) => j.status === "pending" || j.status === "running").length;
    const failed = jobs.filter((j) => j.status === "failed").length;
    if (failed > 0) {
      return {
        status: "Degraded",
        details: `${pending} active/pending, ${failed} failed jobs (${jobs.length} total).`,
      };
    }
    return {
      status: "Healthy",
      details: `${pending} active/pending, ${jobs.length} tracked jobs.`,
    };
  } catch {
    return { status: "Error", details: "Job queue state unavailable." };
  }
}

async function checkConnectorsHealth(dbHealthy) {
  try {
    let connectors = [];
    if (mysqlPool.isMysqlReady() && dbHealthy) {
      const rows = await mysqlPool.query(
        `SELECT data_json FROM app_records WHERE collection_name = 'connectors' AND deleted_at IS NULL`
      );
      connectors = rows
        .map((r) => {
          try {
            return JSON.parse(r.data_json);
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    } else {
      connectors = db.table("connectors").find() || [];
    }

    if (connectors.length === 0) {
      return { status: "Unknown", details: "No connectors configured." };
    }

    const connected = connectors.filter((c) => c.status === "connected" || c.enabled === true).length;
    const errored = connectors.filter((c) => c.status === "error" || c.status === "failed").length;

    if (errored > 0) {
      return { status: "Degraded", details: `${connected} connected, ${errored} errored of ${connectors.length} configured.` };
    }
    if (connected === 0) {
      return { status: "Disconnected", details: `0 of ${connectors.length} configured connectors connected.` };
    }
    return { status: "Healthy", details: `${connected} of ${connectors.length} connectors active.` };
  } catch {
    return { status: "Unknown", details: "Unable to inspect connector state." };
  }
}

async function getSystemHealthReport() {
  const database = await checkDatabaseHealth();
  const [aiProvider, webSearch, storage, connectors] = await Promise.all([
    checkAiProviderHealth(),
    checkWebSearchHealth(),
    checkStorageHealth(),
    checkConnectorsHealth(database.connected),
  ]);
  const fileProcessing = checkFileProcessingHealth();
  const queue = checkQueueHealth();

  const checks = {
    database,
    aiProvider,
    webSearch,
    fileProcessing,
    storage,
    queue,
    connectors,
  };

  const statuses = Object.values(checks).map((c) => c.status);
  let overall = "Healthy";
  if (database.status === "Disconnected" || database.status === "Error" || statuses.includes("Error")) {
    overall = "Unhealthy";
  } else if (statuses.includes("Disconnected") || statuses.includes("Degraded")) {
    overall = "Degraded";
  } else if (statuses.includes("Unknown")) {
    overall = "Degraded";
  }

  return {
    overall,
    checks,
    timestamp: Date.now(),
  };
}

module.exports = {
  checkDatabaseHealth,
  getSystemHealthReport,
};
