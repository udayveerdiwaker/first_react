/**
 * Incremental Migration 003: Admin Analytics, Activity Logs & User Presence
 */

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", "..", ".env") });
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env"), override: true });

const fs = require("fs");
const mysqlPool = require("../mysqlPool");

async function runMigration003() {
  const ok = await mysqlPool.initMysql();
  if (!ok) {
    throw new Error("MySQL is not configured or unreachable. Check backend/.env.");
  }

  const sqlPath = path.join(__dirname, "..", "..", "..", "database", "migrations", "003_admin_analytics_schema.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  const statements = sql
    .split(/;\s*\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("--"));

  for (const stmt of statements) {
    await mysqlPool.query(stmt);
  }
  console.log("[Migration 003] user_activity_logs, user_presence, and admin_settings verified/created.");
}

if (require.main === module) {
  runMigration003()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[Migration 003] Failed:", err.message);
      process.exit(1);
    });
}

module.exports = { runMigration003 };
