/**
 * Live Multi-User Isolation & MySQL Persistence Verification Script
 * Run on your Windows machine against XAMPP MySQL:
 *   node backend/scripts/testMultiUserIsolation.js
 */

const path = require("path");
const assert = require("assert");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), override: true });

const mysqlPool = require("../db/mysqlPool");
const authStore = require("../services/authStore");
const appDataStore = require("../services/appDataStore");
const { hashPassword } = require("../utils/cryptoSecurity");

async function main() {
  const ok = await mysqlPool.initMysql();
  if (!ok) {
    console.error("MySQL not connected:", mysqlPool.getDiagnostics());
    process.exit(1);
  }

  const ts = Date.now();
  const emailA = `isolation_a_${ts}@zyrochat.test`;
  const emailB = `isolation_b_${ts}@zyrochat.test`;
  let userA, userB;

  try {
    userA = await authStore.createUser({
      name: "Isolation User A",
      email: emailA,
      passwordHash: hashPassword("TestPass!99"),
      status: "active",
      roleName: "user",
    });
    userB = await authStore.createUser({
      name: "Isolation User B",
      email: emailB,
      passwordHash: hashPassword("TestPass!99"),
      status: "active",
      roleName: "user",
    });

    const convA = await appDataStore.upsertConversation(userA.id, {
      id: `conv-iso-a-${ts}`,
      title: "User A Private Chat",
    });
    await appDataStore.upsertMessage(userA.id, {
      id: `msg-iso-a-${ts}`,
      conversationId: convA.id,
      role: "user",
      text: "Secret A message",
      status: "completed",
    });

    const convB = await appDataStore.upsertConversation(userB.id, {
      id: `conv-iso-b-${ts}`,
      title: "User B Private Chat",
    });
    await appDataStore.upsertMessage(userB.id, {
      id: `msg-iso-b-${ts}`,
      conversationId: convB.id,
      role: "user",
      text: "Secret B message",
      status: "completed",
    });

    const listA = await appDataStore.listUserConversations(userA.id);
    const listB = await appDataStore.listUserConversations(userB.id);
    assert(listA.some((c) => c.id === convA.id), "User A sees own conversation");
    assert(!listA.some((c) => c.id === convB.id), "User A must NOT see User B conversation");
    assert(listB.some((c) => c.id === convB.id), "User B sees own conversation");
    assert(!listB.some((c) => c.id === convA.id), "User B must NOT see User A conversation");

    const idorRead = await appDataStore.getConversationWithMessages(convB.id, userA.id);
    assert.strictEqual(idorRead.forbidden, true, "Cross-user conversation read must be forbidden");

    const idorDelete = await appDataStore.deleteConversation(convB.id, userA.id);
    assert.strictEqual(idorDelete.forbidden, true, "Cross-user conversation delete must be forbidden");

    await appDataStore.saveUserPreferences(userA.id, { theme: "light", defaultModel: "model-a" });
    await appDataStore.saveUserPreferences(userB.id, { theme: "dark", defaultModel: "model-b" });
    const prefA = await appDataStore.getUserPreferences(userA.id);
    const prefB = await appDataStore.getUserPreferences(userB.id);
    assert.strictEqual(prefA.theme, "light");
    assert.strictEqual(prefB.theme, "dark");

    console.log(JSON.stringify({
      ok: true,
      userAId: userA.id,
      userBId: userB.id,
      isolationVerified: true,
      idorBlocked: true,
    }, null, 2));
  } finally {
    // Clean up only temporary test records
    if (userA?.id) {
      await mysqlPool.query(`DELETE FROM conversations WHERE user_id = ?`, [Number(userA.id)]).catch(() => {});
      await mysqlPool.query(`DELETE FROM users WHERE id = ?`, [Number(userA.id)]).catch(() => {});
    }
    if (userB?.id) {
      await mysqlPool.query(`DELETE FROM conversations WHERE user_id = ?`, [Number(userB.id)]).catch(() => {});
      await mysqlPool.query(`DELETE FROM users WHERE id = ?`, [Number(userB.id)]).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error("[Multi-User Isolation Test Failed]:", err.message);
  process.exit(1);
});
