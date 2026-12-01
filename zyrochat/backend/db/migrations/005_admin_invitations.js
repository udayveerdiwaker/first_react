/**
 * Migration 005: Admin Invitations Table
 * Usage: node backend/db/migrations/005_admin_invitations.js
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
    console.log("[Migration 005] Creating admin_invitations table...");
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS admin_invitations (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        name VARCHAR(150) NOT NULL,
        role_name VARCHAR(64) NOT NULL DEFAULT 'admin',
        permissions_json JSON NULL,
        token_hash CHAR(64) NOT NULL,
        invited_by BIGINT UNSIGNED NULL,
        status ENUM('pending','accepted','revoked','expired') NOT NULL DEFAULT 'pending',
        expires_at DATETIME(3) NOT NULL,
        accepted_at DATETIME(3) NULL,
        created_user_id BIGINT UNSIGNED NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        UNIQUE KEY uq_admin_inv_token_hash (token_hash),
        KEY idx_admin_inv_email (email),
        KEY idx_admin_inv_status_exp (status, expires_at),
        CONSTRAINT fk_admin_inv_by FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT fk_admin_inv_user FOREIGN KEY (created_user_id) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log("[Migration 005] admin_invitations table created successfully.");
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error("[Migration 005] Failed:", err.message);
    process.exit(1);
  });
}

module.exports = { runMigration };
