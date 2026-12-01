/**
 * End-to-End XAMPP MySQL TCP + Pool + CRUD + Rollback Diagnostic Script
 * Run on your local Windows machine: node backend/scripts/testMysqlConnection.js
 */

const path = require("path");
const net = require("net");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), override: true });

const mysqlPool = require("../db/mysqlPool");
const { runDbHealthCheck } = require("./dbHealthCheck");

function checkTcp(host, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    socket.setTimeout(timeoutMs);
    socket.on("connect", () => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok: true });
    });
    socket.on("timeout", () => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok: false, code: "ETIMEDOUT", message: `TCP timeout connecting to ${host}:${port}` });
    });
    socket.on("error", (err) => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, code: err.code || "TCP_ERROR", message: err.message });
    });
  });
}

async function main() {
  const diag = mysqlPool.getDiagnostics();
  console.log("1. Env Config Check:", JSON.stringify({
    configured: diag.configured,
    missingEnvVars: diag.missingEnvVars,
    host: diag.host,
    port: diag.port,
    database: diag.database,
    strictMode: diag.strictMode,
  }));

  if (!diag.configured) {
    console.error("STOP: Add MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD to backend/.env.");
    process.exit(1);
  }

  const tcp = await checkTcp(diag.host, diag.port);
  console.log("2. TCP Reachability:", JSON.stringify(tcp));
  if (!tcp.ok) {
    console.error(`STOP: Cannot reach MySQL over TCP (${tcp.code}: ${tcp.message}). Is XAMPP MySQL running?`);
    process.exit(1);
  }

  const health = await runDbHealthCheck();
  console.log("3. Full MySQL CRUD & Rollback Check:", JSON.stringify(health, null, 2));
}

main().catch((err) => {
  console.error("MySQL Diagnostic Failed:", err.message);
  process.exit(1);
});
