/**
 * Migration 004: Multi-Admin RBAC (super_admin role, granular admin permissions, user_permissions)
 * Usage: node backend/db/migrations/004_multi_admin_rbac.js
 */

const path = require("path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.join(__dirname, "..", "..", "..", ".env") });
dotenv.config({ path: path.join(__dirname, "..", "..", ".env"), override: true });

const NEW_PERMISSIONS = [
  ["admins.manage", "Create, edit, suspend, reset password, and manage administrator accounts"],
  ["roles.manage", "Assign roles and manage administrator permissions"],
  ["analytics.read", "View platform overview, AI usage, image generations, and storage analytics"],
  ["settings.manage", "Manage platform and security settings"],
  ["system.health.read", "View system health diagnostics and error logs"],
];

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
    console.log("[Migration 004] Applying Multi-Admin RBAC schema & permissions...");

    await conn.execute(
      `INSERT IGNORE INTO roles (name, description)
       VALUES ('super_admin', 'Super Administrator with full multi-admin, RBAC, and system control')`
    );

    for (const [key, desc] of NEW_PERMISSIONS) {
      await conn.execute(
        `INSERT IGNORE INTO permissions (permission_key, description) VALUES (?, ?)`,
        [key, desc]
      );
    }

    // Grant all permissions to super_admin
    await conn.execute(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.name = 'super_admin'`
    );

    // Grant default operational permissions to admin (excluding admins.manage, roles.manage, settings.manage)
    const adminDefaultPerms = [
      "chat.read",
      "chat.create",
      "chat.delete",
      "files.upload",
      "files.read",
      "workspace.manage",
      "profile.update",
      "users.manage",
      "security.logs.read",
      "analytics.read",
      "system.health.read",
    ];
    for (const permKey of adminDefaultPerms) {
      await conn.execute(
        `INSERT IGNORE INTO role_permissions (role_id, permission_id)
         SELECT r.id, p.id FROM roles r JOIN permissions p ON p.permission_key = ? WHERE r.name = 'admin'`,
        [permKey]
      );
    }

    // Per-user permission overrides table
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS user_permissions (
        user_id BIGINT UNSIGNED NOT NULL,
        permission_id BIGINT UNSIGNED NOT NULL,
        granted TINYINT(1) NOT NULL DEFAULT 1,
        assigned_by BIGINT UNSIGNED NULL,
        assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (user_id, permission_id),
        KEY idx_user_permissions_perm (permission_id),
        CONSTRAINT fk_up_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_up_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE,
        CONSTRAINT fk_up_assigned_by FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    console.log("[Migration 004] Multi-Admin RBAC migration completed successfully.");
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error("[Migration 004] Failed:", err.message);
    process.exit(1);
  });
}

module.exports = { runMigration };
