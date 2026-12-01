/**
 * Migration 007: Guest Free Trial Sessions table
 * Usage: node backend/db/migrations/007_guest_trial_sessions.js
 */

const path = require("path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.join(__dirname, "..", "..", "..", ".env") });
dotenv.config({ path: path.join(__dirname, "..", "..", ".env"), override: true });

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
    console.log("[Migration 007] Ensuring guest_sessions table...");
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS guest_sessions (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        token_hash VARCHAR(128) NOT NULL UNIQUE,
        ip_address VARCHAR(64) NULL,
        user_agent VARCHAR(255) NULL,
        chat_count INT UNSIGNED NOT NULL DEFAULT 0,
        image_count INT UNSIGNED NOT NULL DEFAULT 0,
        first_interaction_at BIGINT UNSIGNED NULL,
        trial_expires_at BIGINT UNSIGNED NULL,
        last_activity_at BIGINT UNSIGNED NOT NULL,
        created_at BIGINT UNSIGNED NOT NULL,
        converted_user_id VARCHAR(64) NULL,
        INDEX idx_guest_last_activity (last_activity_at),
        INDEX idx_guest_trial_expires (trial_expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log("[Migration 007] Completed successfully.");
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error("[Migration 007] Failed:", err.message);
    process.exit(1);
  });
}

module.exports = { runMigration };
