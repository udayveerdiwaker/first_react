/**
 * Comprehensive MySQL Health-Check & Transaction Verification Script
 * Verifies:
 *   1. MySQL connection
 *   2. Database selection & server version
 *   3. All 22 required auth & app tables
 *   4. Required columns
 *   5. INSERT & SELECT on a temporary test record
 *   6. UPDATE & DELETE of ONLY that temporary test record
 *   7. Transaction rollback safety
 */

require("dotenv").config({ path: require("path").join(__dirname, "..", "..", ".env") });
const assert = require("assert");
const mysqlPool = require("../db/mysqlPool");
const { inspectSchema } = require("../db/migrations/verifySchema");

const TEST_COL = "__healthcheck__";
const TEST_ID = `__zyro_hc_${Date.now()}`;

async function runDbHealthCheck() {
  const results = {
    connected: false,
    database: null,
    serverVersion: null,
    missingTables: [],
    missingColumns: [],
    crudPassed: false,
    rollbackPassed: false,
  };

  const ok = await mysqlPool.initMysql();
  if (!ok) {
    const diag = mysqlPool.getDiagnostics();
    throw new Error(`MySQL connection failed: ${diag.lastError || "MYSQL_* not configured in backend/.env"}`);
  }
  results.connected = true;

  // 2. Database selection & version
  const [info] = await mysqlPool.query("SELECT DATABASE() AS db, VERSION() AS version");
  results.database = info?.db || null;
  results.serverVersion = info?.version || null;
  assert(results.database, "No active MySQL database selected");

  // 3 & 4. Required tables & columns
  const schema = await inspectSchema();
  results.missingTables = [...schema.missingAuthTables, ...schema.missingAppTables];
  results.missingColumns = schema.missingColumns || [];
  if (results.missingTables.length > 0) {
    throw new Error(`Missing required tables: ${results.missingTables.join(", ")}`);
  }

  // 5 & 6. INSERT, SELECT, UPDATE, DELETE on temporary test record only
  try {
    await mysqlPool.query(
      `INSERT INTO app_records (id, collection_name, data_json) VALUES (?, ?, ?)`,
      [TEST_ID, TEST_COL, JSON.stringify({ step: "inserted" })]
    );
    const selected = await mysqlPool.query(
      `SELECT id, data_json FROM app_records WHERE collection_name = ? AND id = ?`,
      [TEST_COL, TEST_ID]
    );
    assert.strictEqual(selected.length, 1, "Temp record should be selectable");

    await mysqlPool.query(
      `UPDATE app_records SET data_json = ? WHERE collection_name = ? AND id = ?`,
      [JSON.stringify({ step: "updated" }), TEST_COL, TEST_ID]
    );
    const updated = await mysqlPool.query(
      `SELECT data_json FROM app_records WHERE collection_name = ? AND id = ?`,
      [TEST_COL, TEST_ID]
    );
    assert.strictEqual(JSON.parse(updated[0].data_json).step, "updated", "Temp record should be updated");

    await mysqlPool.query(
      `DELETE FROM app_records WHERE collection_name = ? AND id = ?`,
      [TEST_COL, TEST_ID]
    );
    const afterDelete = await mysqlPool.query(
      `SELECT id FROM app_records WHERE collection_name = ? AND id = ?`,
      [TEST_COL, TEST_ID]
    );
    assert.strictEqual(afterDelete.length, 0, "Temp record should be deleted");
    results.crudPassed = true;
  } finally {
    await mysqlPool
      .query(`DELETE FROM app_records WHERE collection_name = ? AND id = ?`, [TEST_COL, TEST_ID])
      .catch(() => {});
  }

  // 7. Transaction rollback test
  const rollbackId = `${TEST_ID}_rb`;
  try {
    await mysqlPool.withTransaction(async (conn) => {
      await conn.execute(
        `INSERT INTO app_records (id, collection_name, data_json) VALUES (?, ?, ?)`,
        [rollbackId, TEST_COL, JSON.stringify({ step: "rollback_test" })]
      );
      throw new Error("INTENTIONAL_ROLLBACK_TEST");
    });
  } catch (err) {
    if (err.message !== "INTENTIONAL_ROLLBACK_TEST") throw err;
  }
  const rbCheck = await mysqlPool.query(
    `SELECT id FROM app_records WHERE collection_name = ? AND id = ?`,
    [TEST_COL, rollbackId]
  );
  assert.strictEqual(rbCheck.length, 0, "Rolled-back record must not persist");
  results.rollbackPassed = true;

  return results;
}

if (require.main === module) {
  runDbHealthCheck()
    .then((res) => {
      console.log(JSON.stringify({ ok: true, ...res }, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error(JSON.stringify({ ok: false, error: err.message }, null, 2));
      process.exit(1);
    });
}

module.exports = { runDbHealthCheck };
