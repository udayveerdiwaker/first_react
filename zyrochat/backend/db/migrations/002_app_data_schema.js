/**
 * Incremental Migration 002: Application Data Tables & OTP Verification Columns
 * - Safe to run repeatedly on an existing XAMPP MySQL database.
 * - Never drops, truncates, or overwrites existing tables/records.
 */

require("dotenv").config({ path: require("path").join(__dirname, "..", "..", ".env") });
const fs = require("fs");
const path = require("path");
const mysqlPool = require("../mysqlPool");

async function ensureColumn(tableName, columnName, alterSql) {
  const rows = await mysqlPool.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (rows.length === 0) {
    await mysqlPool.query(`ALTER TABLE ${tableName} ADD COLUMN ${alterSql}`);
    return true;
  }
  return false;
}

async function runMigration002() {
  const ok = await mysqlPool.initMysql();
  if (!ok) {
    throw new Error(
      "MySQL is not configured or unreachable. Check MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD in backend/.env."
    );
  }

  const sqlPath = path.join(__dirname, "..", "..", "..", "database", "migrations", "002_app_data_schema.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  const statements = sql
    .split(/;\s*\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("--"));

  for (const stmt of statements) {
    await mysqlPool.query(stmt);
  }

  // Safely extend email_verification_tokens for 6-digit OTP & brute-force protection
  await ensureColumn("email_verification_tokens", "otp_hash", "otp_hash VARCHAR(64) NULL AFTER token_hash");
  await ensureColumn("email_verification_tokens", "attempts", "attempts INT UNSIGNED NOT NULL DEFAULT 0 AFTER otp_hash");
  await ensureColumn("email_verification_tokens", "max_attempts", "max_attempts INT UNSIGNED NOT NULL DEFAULT 5 AFTER attempts");

  console.log("[Migration 002] Application tables and OTP verification columns verified/applied.");
}

if (require.main === module) {
  runMigration002()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[Migration 002] Failed:", err.message);
      process.exit(1);
    });
}

module.exports = { runMigration002, ensureColumn };
