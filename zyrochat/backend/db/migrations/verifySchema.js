/**
 * Read-Only MySQL Schema Inspector for ZyroChat (XAMPP / MySQL 5.7+ / MariaDB)
 * Inspects tables, columns, primary keys, foreign keys, and indexes without modifying data.
 */

require("dotenv").config({ path: require("path").join(__dirname, "..", "..", ".env") });
const mysqlPool = require("../mysqlPool");

const EXPECTED_AUTH_TABLES = [
  "users",
  "roles",
  "permissions",
  "role_permissions",
  "user_roles",
  "user_sessions",
  "email_verification_tokens",
  "password_reset_tokens",
  "user_two_factor_auth",
  "user_recovery_codes",
  "login_history",
  "security_audit_logs",
];

const EXPECTED_APP_TABLES = [
  "workspaces",
  "workspace_members",
  "projects",
  "conversations",
  "messages",
  "image_generations",
  "uploaded_files",
  "user_preferences",
  "email_delivery_logs",
  "app_records",
];

async function inspectSchema() {
  const ok = await mysqlPool.initMysql();
  if (!ok) {
    throw new Error("Cannot connect to MySQL. Verify MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD in backend/.env.");
  }

  const tables = await mysqlPool.query(
    `SELECT TABLE_NAME, ENGINE, TABLE_ROWS, TABLE_COLLATION
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
     ORDER BY TABLE_NAME`
  );

  const columns = await mysqlPool.query(
    `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
     ORDER BY TABLE_NAME, ORDINAL_POSITION`
  );

  const fks = await mysqlPool.query(
    `SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL
     ORDER BY TABLE_NAME`
  );

  const indexes = await mysqlPool.query(
    `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, COLUMN_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
     ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`
  );

  const existingNames = new Set(tables.map((t) => t.TABLE_NAME));
  const missingAuthTables = EXPECTED_AUTH_TABLES.filter((t) => !existingNames.has(t));
  const missingAppTables = EXPECTED_APP_TABLES.filter((t) => !existingNames.has(t));

  const colSet = new Set(columns.map((c) => `${c.TABLE_NAME}.${c.COLUMN_NAME}`));
  const requiredColumns = [
    "users.email_verified_at",
    "user_sessions.session_token_hash",
    "email_verification_tokens.otp_hash",
    "email_verification_tokens.attempts",
    "email_verification_tokens.max_attempts",
    "conversations.user_id",
    "messages.conversation_id",
    "image_generations.user_id",
    "uploaded_files.user_id",
    "user_preferences.user_id",
  ];
  const missingColumns = requiredColumns.filter((col) => !colSet.has(col));

  return {
    database: process.env.MYSQL_DATABASE,
    tableCount: tables.length,
    tables,
    columnsCount: columns.length,
    foreignKeysCount: fks.length,
    indexesCount: indexes.length,
    missingAuthTables,
    missingAppTables,
    missingColumns,
  };
}

if (require.main === module) {
  inspectSchema()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("[Schema Inspector Error]:", err.message);
      process.exit(1);
    });
}

module.exports = { inspectSchema, EXPECTED_AUTH_TABLES, EXPECTED_APP_TABLES };
