/**
 * Migration 001: ZyroChat MySQL Authentication & RBAC Schema
 * Usage: node backend/db/migrations/001_auth_schema.js
 */

const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.join(__dirname, "..", "..", "..", ".env") });
dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });

async function runMigration() {
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_USER) {
    console.error("Missing MYSQL_HOST or MYSQL_USER in environment variables.");
    process.exit(1);
  }

  const sqlPath = path.join(__dirname, "..", "..", "..", "database", "zyrochat_auth_schema.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");

  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD || "",
    multipleStatements: true,
    timezone: "Z",
    charset: "utf8mb4",
  });

  try {
    console.log("[Migration 001] Applying zyrochat_auth_schema.sql...");
    await conn.query(sql);
    console.log("[Migration 001] Schema and initial roles/permissions applied successfully.");
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error("[Migration 001] Failed:", err.message);
    process.exit(1);
  });
}

module.exports = { runMigration };
