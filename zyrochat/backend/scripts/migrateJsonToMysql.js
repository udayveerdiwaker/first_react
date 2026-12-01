/**
 * Safe, Idempotent JSON-to-MySQL Migration Script for ZyroChat (Phase 3)
 *
 * Improvements:
 * - Creates a timestamped backup of backend/data/zyrochat.db.json before migration
 * - Never modifies or deletes the original JSON file
 * - Preserves soft-delete state (migrates deleted_at timestamps instead of dropping records)
 * - Auto-recovers missing parent conversations for orphaned messages so FK constraints pass
 * - Replaces silent INSERT IGNORE with explicit existence checks + strict INSERT inside a transaction
 * - Migrates users, workspaces, workspace_members, projects, conversations, messages,
 *   image_generations, and all secondary app_records collections
 */

require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const fs = require("fs");
const path = require("path");
const mysqlPool = require("../db/mysqlPool");
const { runMigration002 } = require("../db/migrations/002_app_data_schema");
const { hashPassword } = require("../utils/cryptoSecurity");

const JSON_DB_PATH = path.join(__dirname, "..", "data", "zyrochat.db.json");
const BACKUP_DIR = path.join(__dirname, "..", "data", "backups");

function toMysqlUtc(ts) {
  if (!ts) return null;
  const d = ts instanceof Date ? ts : new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function nowMysqlUtc() {
  return new Date().toISOString().slice(0, 23).replace("T", " ");
}

async function migrateJsonToMysql({ jsonPath = JSON_DB_PATH, dryRun = false } = {}) {
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`JSON database file not found at ${jsonPath}`);
  }

  const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const summary = {
    backupCreated: false,
    backupPath: null,
    dryRun,
    recoveredParentConversations: 0,
    userIdMapping: {},
    collections: {},
  };

  const bump = (col, key) => {
    if (!summary.collections[col]) {
      summary.collections[col] = { total: 0, active: 0, softDeleted: 0, migrated: 0, skipped: 0, failed: 0 };
    }
    summary.collections[col][key] += 1;
  };

  for (const [col, arr] of Object.entries(raw)) {
    if (!Array.isArray(arr)) continue;
    const active = arr.filter((r) => !r.deletedAt).length;
    const softDeleted = arr.filter((r) => Boolean(r.deletedAt)).length;
    summary.collections[col] = {
      total: arr.length,
      active,
      softDeleted,
      migrated: 0,
      skipped: 0,
      failed: 0,
    };
  }

  // Analyze orphaned messages before migration
  const convIdSet = new Set((raw.conversations || []).map((c) => String(c.id)));
  const missingConvIds = new Set();
  for (const m of Array.isArray(raw.messages) ? raw.messages : []) {
    if (m && m.conversationId && !convIdSet.has(String(m.conversationId))) {
      missingConvIds.add(String(m.conversationId));
    }
  }
  summary.recoveredParentConversations = missingConvIds.size;

  if (dryRun) {
    for (const u of Array.isArray(raw.users) ? raw.users : []) {
      summary.userIdMapping[String(u.id)] = `${u.email} -> (MySQL BIGINT by email)`;
    }
    return summary;
  }

  // Create timestamped backup before touching MySQL
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
  const backupName = `zyrochat.db.json.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
  const backupPath = path.join(BACKUP_DIR, backupName);
  fs.copyFileSync(jsonPath, backupPath);
  summary.backupCreated = true;
  summary.backupPath = backupPath;

  await runMigration002();

  const userIdMap = new Map();

  await mysqlPool.withTransaction(async (conn) => {
    // 1. Users (explicit existence check by email; never silently ignore errors)
    for (const u of Array.isArray(raw.users) ? raw.users : []) {
      if (!u || !u.email) {
        bump("users", "skipped");
        continue;
      }
      const email = String(u.email).trim().toLowerCase();
      const [existing] = await conn.execute(`SELECT id FROM users WHERE email = ? LIMIT 1`, [email]);
      if (existing.length > 0) {
        userIdMap.set(String(u.id), Number(existing[0].id));
        summary.userIdMapping[String(u.id)] = Number(existing[0].id);
        bump("users", "skipped");
        continue;
      }
      const pwHash = u.passwordHash || hashPassword("TempMigrate!999");
      const status =
        u.status === "suspended"
          ? "suspended"
          : u.status === "pending_verification"
          ? "pending_verification"
          : "active";
      const [ins] = await conn.execute(
        `INSERT INTO users (name, email, password_hash, status, email_verified_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          String(u.name || "User").slice(0, 150),
          email.slice(0, 255),
          pwHash,
          status,
          status === "active" ? toMysqlUtc(u.createdAt) || nowMysqlUtc() : null,
          toMysqlUtc(u.createdAt) || nowMysqlUtc(),
          toMysqlUtc(u.updatedAt || u.createdAt) || nowMysqlUtc(),
        ]
      );
      const newId = Number(ins.insertId);
      userIdMap.set(String(u.id), newId);
      summary.userIdMapping[String(u.id)] = newId;

      const roleName = u.role === "admin" ? "admin" : "user";
      const [roleRows] = await conn.execute(`SELECT id FROM roles WHERE name = ? LIMIT 1`, [roleName]);
      if (roleRows.length > 0) {
        const [urExisting] = await conn.execute(
          `SELECT 1 FROM user_roles WHERE user_id = ? AND role_id = ? LIMIT 1`,
          [newId, roleRows[0].id]
        );
        if (urExisting.length === 0) {
          await conn.execute(`INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)`, [
            newId,
            roleRows[0].id,
          ]);
        }
      }
      bump("users", "migrated");
    }

    const mapUid = (legacyId) => {
      if (!legacyId) return null;
      if (userIdMap.has(String(legacyId))) return userIdMap.get(String(legacyId));
      const n = Number(legacyId);
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    // 2. Workspaces (preserving deleted_at)
    for (const w of Array.isArray(raw.workspaces) ? raw.workspaces : []) {
      if (!w || !w.id) {
        bump("workspaces", "skipped");
        continue;
      }
      const [existing] = await conn.execute(`SELECT id FROM workspaces WHERE id = ? LIMIT 1`, [String(w.id)]);
      if (existing.length > 0) {
        bump("workspaces", "skipped");
        continue;
      }
      await conn.execute(
        `INSERT INTO workspaces (id, name, description, owner_id, is_default, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(w.id).slice(0, 64),
          String(w.name || "Workspace").slice(0, 150),
          w.description || "",
          mapUid(w.ownerId),
          w.isDefault ? 1 : 0,
          toMysqlUtc(w.createdAt) || nowMysqlUtc(),
          toMysqlUtc(w.updatedAt || w.createdAt) || nowMysqlUtc(),
          toMysqlUtc(w.deletedAt),
        ]
      );
      bump("workspaces", "migrated");
    }

    // 3. Workspace Members
    for (const wm of Array.isArray(raw.workspace_members) ? raw.workspace_members : []) {
      if (!wm || !wm.id || !wm.workspaceId) {
        bump("workspace_members", "skipped");
        continue;
      }
      const mappedUid = mapUid(wm.userId);
      if (!mappedUid) {
        bump("workspace_members", "skipped");
        continue;
      }
      const [existing] = await conn.execute(
        `SELECT id FROM workspace_members WHERE workspace_id = ? AND user_id = ? LIMIT 1`,
        [String(wm.workspaceId), mappedUid]
      );
      if (existing.length > 0) {
        bump("workspace_members", "skipped");
        continue;
      }
      await conn.execute(
        `INSERT INTO workspace_members (id, workspace_id, user_id, role, created_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          String(wm.id).slice(0, 64),
          String(wm.workspaceId).slice(0, 64),
          mappedUid,
          String(wm.role || "member").slice(0, 32),
          toMysqlUtc(wm.createdAt) || nowMysqlUtc(),
          toMysqlUtc(wm.deletedAt),
        ]
      );
      bump("workspace_members", "migrated");
    }

    // 4. Projects (preserving deleted_at)
    for (const p of Array.isArray(raw.projects) ? raw.projects : []) {
      if (!p || !p.id) {
        bump("projects", "skipped");
        continue;
      }
      const [existing] = await conn.execute(`SELECT id FROM projects WHERE id = ? LIMIT 1`, [String(p.id)]);
      if (existing.length > 0) {
        bump("projects", "skipped");
        continue;
      }
      await conn.execute(
        `INSERT INTO projects (id, workspace_id, user_id, name, description, instructions, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(p.id).slice(0, 64),
          p.workspaceId || "ws-default",
          mapUid(p.userId),
          String(p.name || "Project").slice(0, 150),
          p.description || "",
          p.instructions || "",
          toMysqlUtc(p.createdAt) || nowMysqlUtc(),
          toMysqlUtc(p.updatedAt || p.createdAt) || nowMysqlUtc(),
          toMysqlUtc(p.deletedAt),
        ]
      );
      bump("projects", "migrated");
    }

    // 5. Conversations (active AND soft-deleted, preserving deleted_at)
    const knownConvIds = new Set();
    for (const c of Array.isArray(raw.conversations) ? raw.conversations : []) {
      if (!c || !c.id) {
        bump("conversations", "skipped");
        continue;
      }
      const cid = String(c.id).slice(0, 64);
      knownConvIds.add(cid);
      const [existing] = await conn.execute(`SELECT id FROM conversations WHERE id = ? LIMIT 1`, [cid]);
      if (existing.length > 0) {
        bump("conversations", "skipped");
        continue;
      }
      await conn.execute(
        `INSERT INTO conversations
         (id, workspace_id, user_id, title, metadata_json, parent_conversation_id, branched_from_message_id, is_archived, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        [
          cid,
          c.workspaceId || "ws-default",
          mapUid(c.userId),
          String(c.title || "New Conversation").slice(0, 255),
          JSON.stringify({ pinned: Boolean(c.pinned) }),
          c.parentConversationId || null,
          c.branchedFromMessageId || null,
          toMysqlUtc(c.createdAt) || nowMysqlUtc(),
          toMysqlUtc(c.updatedAt || c.createdAt) || nowMysqlUtc(),
          toMysqlUtc(c.deletedAt),
        ]
      );
      bump("conversations", "migrated");
    }

    // 6. Auto-recover missing parent conversations referenced by messages so FK integrity holds
    for (const m of Array.isArray(raw.messages) ? raw.messages : []) {
      if (!m || !m.conversationId) continue;
      const cid = String(m.conversationId).slice(0, 64);
      if (knownConvIds.has(cid)) continue;
      knownConvIds.add(cid);
      const [existing] = await conn.execute(`SELECT id FROM conversations WHERE id = ? LIMIT 1`, [cid]);
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO conversations
           (id, workspace_id, user_id, title, metadata_json, is_archived, created_at, updated_at, deleted_at)
           VALUES (?, 'ws-default', ?, 'Recovered Conversation', ?, 0, ?, ?, ?)`,
          [
            cid,
            mapUid(m.userId || "usr-admin"),
            JSON.stringify({ recoveredFromMessages: true }),
            toMysqlUtc(m.createdAt) || nowMysqlUtc(),
            toMysqlUtc(m.updatedAt || m.createdAt) || nowMysqlUtc(),
            toMysqlUtc(m.deletedAt),
          ]
        );
      }
    }

    // 7. Messages (active AND soft-deleted, preserving deleted_at)
    for (const m of Array.isArray(raw.messages) ? raw.messages : []) {
      if (!m || !m.id || !m.conversationId) {
        bump("messages", "skipped");
        continue;
      }
      const mid = String(m.id).slice(0, 64);
      const [existing] = await conn.execute(`SELECT id FROM messages WHERE id = ? LIMIT 1`, [mid]);
      if (existing.length > 0) {
        bump("messages", "skipped");
        continue;
      }
      await conn.execute(
        `INSERT INTO messages
         (id, conversation_id, user_id, role, text, status, generation_id, request_id, error_text, sources_json, attachments_json, model_info, timezone, image_generation_json, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mid,
          String(m.conversationId).slice(0, 64),
          mapUid(m.userId || "usr-admin"),
          String(m.role || "user").slice(0, 32),
          m.text != null ? String(m.text) : "",
          String(m.status || "completed").slice(0, 32),
          m.generationId || null,
          m.requestId || null,
          m.error || null,
          m.sources ? JSON.stringify(m.sources) : null,
          m.attachments ? JSON.stringify(m.attachments) : null,
          m.model || null,
          m.timezone || null,
          m.imageGeneration ? JSON.stringify(m.imageGeneration) : null,
          toMysqlUtc(m.createdAt) || nowMysqlUtc(),
          toMysqlUtc(m.updatedAt || m.createdAt) || nowMysqlUtc(),
          toMysqlUtc(m.deletedAt),
        ]
      );
      bump("messages", "migrated");
    }

    // 8. Image Generations (preserving deleted_at)
    for (const img of Array.isArray(raw.image_generations) ? raw.image_generations : []) {
      if (!img || !img.id) {
        bump("image_generations", "skipped");
        continue;
      }
      const imgId = String(img.id).slice(0, 64);
      const [existing] = await conn.execute(`SELECT id FROM image_generations WHERE id = ? LIMIT 1`, [imgId]);
      if (existing.length > 0) {
        bump("image_generations", "skipped");
        continue;
      }
      await conn.execute(
        `INSERT INTO image_generations
         (id, user_id, workspace_id, conversation_id, message_id, generation_id, provider, model, prompt, revised_prompt, aspect_ratio, quality, style, status, image_url, local_path, mime_type, created_at, completed_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          imgId,
          mapUid(img.userId),
          img.workspaceId || "ws-default",
          img.conversationId || null,
          img.messageId || null,
          img.generationId || null,
          img.provider || null,
          img.model || null,
          img.prompt || null,
          img.revisedPrompt || null,
          img.aspectRatio || null,
          img.quality || null,
          img.style || null,
          img.status || "completed",
          img.imageUrl || null,
          img.localPath || null,
          img.mimeType || "image/png",
          toMysqlUtc(img.createdAt) || nowMysqlUtc(),
          toMysqlUtc(img.completedAt || img.createdAt) || nowMysqlUtc(),
          toMysqlUtc(img.deletedAt),
        ]
      );
      bump("image_generations", "migrated");
    }

    // 9. Secondary collections in app_records (preserving deleted_at)
    const appCollections = [
      "knowledge_bases",
      "knowledge_documents",
      "knowledge_chunks",
      "workflows",
      "workflow_runs",
      "connectors",
      "research_sessions",
      "artifacts",
      "artifact_versions",
      "feedback",
      "usage_events",
      "audit_logs",
      "system_errors",
      "generations",
    ];
    for (const col of appCollections) {
      for (const rec of Array.isArray(raw[col]) ? raw[col] : []) {
        if (!rec || !rec.id) {
          bump(col, "skipped");
          continue;
        }
        const recId = String(rec.id).slice(0, 64);
        const [existing] = await conn.execute(
          `SELECT id FROM app_records WHERE collection_name = ? AND id = ? LIMIT 1`,
          [col, recId]
        );
        if (existing.length > 0) {
          bump(col, "skipped");
          continue;
        }
        await conn.execute(
          `INSERT INTO app_records (id, collection_name, user_id, workspace_id, data_json, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            recId,
            col,
            mapUid(rec.userId),
            rec.workspaceId ? String(rec.workspaceId).slice(0, 64) : null,
            JSON.stringify(rec),
            toMysqlUtc(rec.createdAt) || nowMysqlUtc(),
            toMysqlUtc(rec.updatedAt || rec.createdAt) || nowMysqlUtc(),
            toMysqlUtc(rec.deletedAt),
          ]
        );
        bump(col, "migrated");
      }
    }
  });

  return summary;
}

if (require.main === module) {
  const dryRun = process.argv.includes("--dry-run");
  migrateJsonToMysql({ dryRun })
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("[JSON->MySQL Migration Error]:", err.message);
      process.exit(1);
    });
}

module.exports = { migrateJsonToMysql };
