/**
 * Post-Migration Verification Script for ZyroChat
 * Compares JSON counts (active + soft-deleted) against MySQL counts and verifies FK integrity.
 */

require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const fs = require("fs");
const path = require("path");
const mysqlPool = require("../db/mysqlPool");

const JSON_DB_PATH = path.join(__dirname, "..", "data", "zyrochat.db.json");

async function verifyMigration(jsonPath = JSON_DB_PATH) {
  const ok = await mysqlPool.initMysql();
  if (!ok) {
    throw new Error("MySQL is not connected. Configure backend/.env before running verifyMigration.js.");
  }

  const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const tableChecks = [
    ["users", "users", false],
    ["workspaces", "workspaces", true],
    ["workspace_members", "workspace_members", true],
    ["projects", "projects", true],
    ["conversations", "conversations", true],
    ["messages", "messages", true],
    ["image_generations", "image_generations", true],
  ];

  const report = { tables: {}, appRecords: {}, relationshipChecks: {} };

  for (const [jsonKey, mysqlTable, hasSoftDelete] of tableChecks) {
    const arr = Array.isArray(raw[jsonKey]) ? raw[jsonKey] : [];
    const jsonActive = arr.filter((r) => !r.deletedAt).length;
    const jsonSoftDeleted = arr.filter((r) => Boolean(r.deletedAt)).length;
    const [activeRow] = await mysqlPool.query(
      hasSoftDelete
        ? `SELECT COUNT(*) AS cnt FROM ${mysqlTable} WHERE deleted_at IS NULL`
        : `SELECT COUNT(*) AS cnt FROM ${mysqlTable}`
    );
    const [deletedRow] = hasSoftDelete
      ? await mysqlPool.query(`SELECT COUNT(*) AS cnt FROM ${mysqlTable} WHERE deleted_at IS NOT NULL`)
      : [{ cnt: 0 }];

    report.tables[mysqlTable] = {
      jsonTotal: arr.length,
      jsonActive,
      jsonSoftDeleted,
      mysqlActive: Number(activeRow.cnt),
      mysqlSoftDeleted: Number(deletedRow.cnt),
    };
  }

  const appRows = await mysqlPool.query(
    `SELECT collection_name,
            SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS active_cnt,
            SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS deleted_cnt
     FROM app_records
     GROUP BY collection_name`
  );
  for (const r of appRows) {
    report.appRecords[r.collection_name] = {
      mysqlActive: Number(r.active_cnt),
      mysqlSoftDeleted: Number(r.deleted_cnt),
    };
  }

  // Relationship integrity checks
  const [orphanMsgs] = await mysqlPool.query(
    `SELECT COUNT(*) AS cnt FROM messages m LEFT JOIN conversations c ON m.conversation_id = c.id WHERE c.id IS NULL`
  );
  const [orphanMembers] = await mysqlPool.query(
    `SELECT COUNT(*) AS cnt FROM workspace_members wm LEFT JOIN workspaces w ON wm.workspace_id = w.id WHERE w.id IS NULL`
  );
  report.relationshipChecks = {
    orphanedMessages: Number(orphanMsgs.cnt),
    orphanedWorkspaceMembers: Number(orphanMembers.cnt),
  };

  return report;
}

if (require.main === module) {
  verifyMigration()
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("[Verify Migration Error]:", err.message);
      process.exit(1);
    });
}

module.exports = { verifyMigration };
