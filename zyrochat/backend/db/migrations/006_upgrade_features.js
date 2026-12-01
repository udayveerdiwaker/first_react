/**
 * Migration 006: Suspension metadata, Terms acceptance tracking, and Workspace settings JSON
 * Usage: node backend/db/migrations/006_upgrade_features.js
 */

const path = require("path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.join(__dirname, "..", "..", "..", ".env") });
dotenv.config({ path: path.join(__dirname, "..", "..", ".env"), override: true });

async function ensureColumn(conn, tableName, columnName, alterSql) {
  const [cols] = await conn.execute(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (cols.length === 0) {
    await conn.execute(alterSql);
    console.log(`[Migration 006] Added ${tableName}.${columnName}`);
  }
}

async function runMigration() {
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_USER || !process.env.MYSQL_DATABASE) {
    console.error("Missing MYSQL_HOST, MYSQL_USER, or MYSQL_DATABASE in environment variables.");
    process.exit(1);
  }

  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD || "",
    database: process.env.MYSQL_DATABASE,
    timezone: "Z",
    charset: "utf8mb4",
  });

  try {
    console.log("[Migration 006] Applying upgrade columns...");

    await ensureColumn(conn, "users", "suspension_reason", `ALTER TABLE users ADD COLUMN suspension_reason VARCHAR(500) NULL AFTER status`);
    await ensureColumn(conn, "users", "suspended_at", `ALTER TABLE users ADD COLUMN suspended_at DATETIME(3) NULL AFTER suspension_reason`);
    await ensureColumn(conn, "users", "suspended_by", `ALTER TABLE users ADD COLUMN suspended_by BIGINT UNSIGNED NULL AFTER suspended_at`);
    await ensureColumn(conn, "users", "terms_accepted_version", `ALTER TABLE users ADD COLUMN terms_accepted_version VARCHAR(32) NULL AFTER deleted_at`);
    await ensureColumn(conn, "users", "terms_accepted_at", `ALTER TABLE users ADD COLUMN terms_accepted_at DATETIME(3) NULL AFTER terms_accepted_version`);

    await ensureColumn(conn, "user_preferences", "settings_json", `ALTER TABLE user_preferences ADD COLUMN settings_json JSON NULL`);
    await ensureColumn(conn, "user_preferences", "cookie_consent_json", `ALTER TABLE user_preferences ADD COLUMN cookie_consent_json JSON NULL`);

    console.log("[Migration 006] Completed successfully.");
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error("[Migration 006] Failed:", err.message);
    process.exit(1);
  });
}

module.exports = { runMigration };
