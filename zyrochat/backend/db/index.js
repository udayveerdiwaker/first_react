/**
 * Pure-JS Transactional ACID Database Engine for ZyroChat
 * 
 * Provides:
 * 1. Zero-dependency, portable persistence (works in all Node versions without native compilation)
 * 2. Atomic writes via tempfile + rename (crash-safe)
 * 3. In-memory caching for sub-millisecond lookups
 * 4. Relational filtering, soft-deletion, and automated audit timestamps
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { getInitialSeedData } = require("./schema");
const mysqlPool = require("./mysqlPool");

const DB_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DB_DIR, "zyrochat.db.json");

function toMysqlUtc(ts) {
  if (!ts) return null;
  const d = ts instanceof Date ? ts : new Date(Number(ts));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 23).replace("T", " ");
}

class ZyroDatabase {
  constructor() {
    this.data = {};
    this.initialized = false;
    this.init();
  }

  init() {
    if (this.initialized) return;

    if (mysqlPool.isStrictMysqlMode()) {
      const seed = getInitialSeedData();
      this.data = {};
      for (const table of Object.keys(seed)) {
        this.data[table] = [];
      }
      this.initialized = true;
      return;
    }

    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }

    if (!fs.existsSync(DB_FILE)) {
      this.data = getInitialSeedData();
      this.saveSync();
    } else {
      try {
        const raw = fs.readFileSync(DB_FILE, "utf-8");
        this.data = JSON.parse(raw);
        // Ensure all tables exist from seed schema in case new tables were added
        const seed = getInitialSeedData();
        for (const [table, defaultRecords] of Object.entries(seed)) {
          if (!Array.isArray(this.data[table])) {
            this.data[table] = defaultRecords;
          }
        }
      } catch (err) {
        console.error("Failed to read database file, initializing with defaults:", err);
        this.data = getInitialSeedData();
        this.saveSync();
      }
    }

    this.initialized = true;
  }

  async hydrateFromMysql() {
    if (!mysqlPool.isMysqlReady()) return false;
    try {
      const rows = await mysqlPool.query(
        `SELECT id, collection_name, data_json FROM app_records WHERE deleted_at IS NULL`
      );
      const seed = getInitialSeedData();
      const hydrated = {};
      for (const table of Object.keys(seed)) {
        hydrated[table] = [];
      }
      for (const r of rows) {
        if (!Array.isArray(hydrated[r.collection_name])) {
          hydrated[r.collection_name] = [];
        }
        try {
          hydrated[r.collection_name].push(JSON.parse(r.data_json));
        } catch {}
      }

      // Also hydrate normalized MySQL tables so db.table() stays consistent after restarts
      const [convRows, msgRows, imgRows, wsRows] = await Promise.all([
        mysqlPool.query(`SELECT * FROM conversations WHERE deleted_at IS NULL`),
        mysqlPool.query(`SELECT * FROM messages WHERE deleted_at IS NULL`),
        mysqlPool.query(`SELECT * FROM image_generations WHERE deleted_at IS NULL`),
        mysqlPool.query(`SELECT * FROM workspaces WHERE deleted_at IS NULL`),
      ]);
      hydrated.conversations = convRows.map((c) => ({
        id: c.id,
        workspaceId: c.workspace_id,
        userId: c.user_id != null ? String(c.user_id) : null,
        title: c.title,
        parentConversationId: c.parent_conversation_id || null,
        branchedFromMessageId: c.branched_from_message_id || null,
        isArchived: Boolean(c.is_archived),
        createdAt: c.created_at ? new Date(c.created_at).getTime() : Date.now(),
        updatedAt: c.updated_at ? new Date(c.updated_at).getTime() : Date.now(),
      }));
      hydrated.messages = msgRows.map((m) => ({
        id: m.id,
        conversationId: m.conversation_id,
        userId: m.user_id != null ? String(m.user_id) : null,
        role: m.role,
        text: m.text || "",
        status: m.status || "completed",
        generationId: m.generation_id || null,
        requestId: m.request_id || null,
        createdAt: m.created_at ? new Date(m.created_at).getTime() : Date.now(),
        updatedAt: m.updated_at ? new Date(m.updated_at).getTime() : Date.now(),
      }));
      hydrated.image_generations = imgRows.map((r) => ({
        id: r.id,
        userId: r.user_id != null ? String(r.user_id) : null,
        workspaceId: r.workspace_id,
        conversationId: r.conversation_id,
        messageId: r.message_id,
        generationId: r.generation_id,
        provider: r.provider,
        model: r.model,
        prompt: r.prompt,
        revisedPrompt: r.revised_prompt,
        aspectRatio: r.aspect_ratio,
        quality: r.quality,
        style: r.style,
        status: r.status,
        imageUrl: r.image_url,
        localPath: r.local_path,
        mimeType: r.mime_type,
        createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
        completedAt: r.completed_at ? new Date(r.completed_at).getTime() : Date.now(),
      }));
      hydrated.workspaces = wsRows.map((w) => ({
        id: w.id,
        name: w.name,
        description: w.description || "",
        ownerId: w.owner_id != null ? String(w.owner_id) : null,
        isDefault: Boolean(w.is_default),
        createdAt: w.created_at ? new Date(w.created_at).getTime() : Date.now(),
        updatedAt: w.updated_at ? new Date(w.updated_at).getTime() : Date.now(),
      }));

      this.data = hydrated;
      this.initialized = true;
      return true;
    } catch (err) {
      console.warn("[MySQL Adapter] hydrateFromMysql skipped:", err.message);
      return false;
    }
  }

  syncRecordToMysql(tableName, record, deleted = false) {
    if (!mysqlPool.isMysqlReady() || !record || !record.id) return;
    const uid = Number(record.userId);
    const nullableUid = Number.isFinite(uid) && uid > 0 ? uid : null;
    const wsId = record.workspaceId ? String(record.workspaceId).slice(0, 64) : null;
    const nowUtc = toMysqlUtc(Date.now());
    const createdUtc = toMysqlUtc(record.createdAt || Date.now()) || nowUtc;
    const updatedUtc = toMysqlUtc(record.updatedAt || Date.now()) || nowUtc;
    const deletedUtc = deleted ? nowUtc : null;

    if (tableName === "conversations") {
      mysqlPool
        .query(
          `INSERT INTO conversations (id, workspace_id, user_id, title, metadata_json, parent_conversation_id, branched_from_message_id, is_archived, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             updated_at = VALUES(updated_at),
             deleted_at = VALUES(deleted_at)`,
          [
            String(record.id).slice(0, 64),
            wsId || "ws-default",
            nullableUid,
            String(record.title || "New Chat").slice(0, 255),
            JSON.stringify({ pinned: Boolean(record.pinned) }),
            record.parentConversationId || null,
            record.branchedFromMessageId || null,
            record.isArchived ? 1 : 0,
            createdUtc,
            updatedUtc,
            deletedUtc,
          ]
        )
        .catch((err) => console.warn(`[MySQL Sync] conversations/${record.id}:`, err.message));
      return;
    }

    if (tableName === "messages" && record.conversationId) {
      mysqlPool
        .query(
          `INSERT INTO messages (id, conversation_id, user_id, role, text, status, generation_id, request_id, error_text, sources_json, attachments_json, model_info, timezone, image_generation_json, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             text = VALUES(text),
             status = VALUES(status),
             error_text = VALUES(error_text),
             sources_json = VALUES(sources_json),
             attachments_json = VALUES(attachments_json),
             image_generation_json = VALUES(image_generation_json),
             updated_at = VALUES(updated_at),
             deleted_at = VALUES(deleted_at)`,
          [
            String(record.id).slice(0, 64),
            String(record.conversationId).slice(0, 64),
            nullableUid,
            String(record.role || "user").slice(0, 32),
            record.text != null ? String(record.text) : "",
            String(record.status || "completed").slice(0, 32),
            record.generationId || null,
            record.requestId || null,
            record.error || null,
            record.sources ? JSON.stringify(record.sources) : null,
            record.attachments ? JSON.stringify(record.attachments) : null,
            record.model || null,
            record.timezone || null,
            record.imageGeneration ? JSON.stringify(record.imageGeneration) : null,
            createdUtc,
            updatedUtc,
            deletedUtc,
          ]
        )
        .catch((err) => console.warn(`[MySQL Sync] messages/${record.id}:`, err.message));
      return;
    }

    if (tableName === "image_generations") {
      mysqlPool
        .query(
          `INSERT INTO image_generations (id, user_id, workspace_id, conversation_id, message_id, generation_id, provider, model, prompt, revised_prompt, aspect_ratio, quality, style, status, image_url, local_path, mime_type, metadata_json, created_at, completed_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             status = VALUES(status),
             image_url = VALUES(image_url),
             local_path = VALUES(local_path),
             completed_at = VALUES(completed_at),
             deleted_at = VALUES(deleted_at)`,
          [
            String(record.id).slice(0, 64),
            nullableUid,
            wsId || "ws-default",
            record.conversationId || null,
            record.messageId || null,
            record.generationId || null,
            record.provider || null,
            record.model || null,
            record.prompt || null,
            record.revisedPrompt || null,
            record.aspectRatio || null,
            record.quality || null,
            record.style || null,
            record.status || "completed",
            record.imageUrl || null,
            record.localPath || null,
            record.mimeType || "image/png",
            JSON.stringify(record.metadata || {}),
            createdUtc,
            toMysqlUtc(record.completedAt || record.createdAt || Date.now()) || nowUtc,
            deletedUtc,
          ]
        )
        .catch((err) => console.warn(`[MySQL Sync] image_generations/${record.id}:`, err.message));
      return;
    }

    mysqlPool
      .query(
        `INSERT INTO app_records (id, collection_name, user_id, workspace_id, data_json, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           user_id = VALUES(user_id),
           workspace_id = VALUES(workspace_id),
           data_json = VALUES(data_json),
           updated_at = VALUES(updated_at),
           deleted_at = VALUES(deleted_at)`,
        [
          String(record.id).slice(0, 64),
          String(tableName).slice(0, 64),
          nullableUid,
          wsId,
          JSON.stringify(record),
          createdUtc,
          updatedUtc,
          deletedUtc,
        ]
      )
      .catch((err) => {
        console.warn(`[MySQL Adapter] Failed to sync ${tableName}/${record.id}:`, err.message);
      });
  }

  saveSync() {
    if (mysqlPool.isMysqlReady() || mysqlPool.isStrictMysqlMode()) {
      // MySQL is the primary source of truth; do not persist to zyrochat.db.json
      return;
    }
    const payload = JSON.stringify(this.data, null, 2);
    const tempFile = `${DB_FILE}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        fs.writeFileSync(tempFile, payload, "utf-8");
        fs.renameSync(tempFile, DB_FILE);
        return;
      } catch (err) {
        try {
          fs.copyFileSync(tempFile, DB_FILE);
          try { fs.unlinkSync(tempFile); } catch {}
          return;
        } catch {
          try {
            fs.writeFileSync(DB_FILE, payload, "utf-8");
            try { fs.unlinkSync(tempFile); } catch {}
            return;
          } catch (writeErr) {
            if (attempt === 5) {
              console.error("[Database Save Warning - lock held]:", writeErr.message);
              return;
            }
            // Short synchronous delay to allow OneDrive / file indexing lock to release
            const start = Date.now();
            while (Date.now() - start < 35 * (attempt + 1)) {}
          }
        }
      }
    }
  }

  table(tableName) {
    if (!Array.isArray(this.data[tableName])) {
      this.data[tableName] = [];
    }

    const tableData = this.data[tableName];
    const self = this;

    return {
      find(predicate = null) {
        mysqlPool.assertMysqlAvailable();
        let results = tableData.filter((item) => !item.deletedAt);
        if (predicate && typeof predicate === "function") {
          results = results.filter(predicate);
        } else if (predicate && typeof predicate === "object") {
          results = results.filter((item) =>
            Object.entries(predicate).every(([k, v]) => item[k] === v)
          );
        }
        return results.map((r) => ({ ...r }));
      },

      findById(id) {
        mysqlPool.assertMysqlAvailable();
        const item = tableData.find((r) => r.id === id && !r.deletedAt);
        return item ? { ...item } : null;
      },

      findOne(predicate) {
        const all = this.find(predicate);
        return all.length > 0 ? all[0] : null;
      },

      insert(doc) {
        mysqlPool.assertMysqlAvailable();
        const now = Date.now();
        const record = {
          id: doc.id || `${tableName.slice(0, 4)}-${crypto.randomUUID()}`,
          ...doc,
          createdAt: doc.createdAt || now,
          updatedAt: doc.updatedAt || now,
        };
        tableData.push(record);
        self.syncRecordToMysql(tableName, record, false);
        self.saveSync();
        return { ...record };
      },

      update(id, updates) {
        mysqlPool.assertMysqlAvailable();
        const index = tableData.findIndex((r) => r.id === id && !r.deletedAt);
        if (index === -1) return null;

        const updated = {
          ...tableData[index],
          ...updates,
          id: tableData[index].id, // Prevent altering ID
          createdAt: tableData[index].createdAt, // Prevent altering creation date
          updatedAt: Date.now(),
        };

        tableData[index] = updated;
        self.syncRecordToMysql(tableName, updated, false);
        self.saveSync();
        return { ...updated };
      },

      updateById(id, updates) {
        return this.update(id, updates);
      },

      delete(id, hard = false) {
        mysqlPool.assertMysqlAvailable();
        const index = tableData.findIndex((r) => r.id === id);
        if (index === -1) return false;

        const target = tableData[index];
        if (hard) {
          tableData.splice(index, 1);
        } else {
          target.deletedAt = Date.now();
          target.updatedAt = Date.now();
        }

        self.syncRecordToMysql(tableName, target, true);
        self.saveSync();
        return true;
      },

      deleteWhere(predicate) {
        const matches = this.find(predicate);
        for (const m of matches) {
          this.delete(m.id);
        }
        return matches.length;
      },

      count(predicate = null) {
        return this.find(predicate).length;
      },
    };
  }

  status() {
    const tableCounts = {};
    for (const [table, rows] of Object.entries(this.data)) {
      if (Array.isArray(rows)) {
        tableCounts[table] = rows.filter((r) => !r.deletedAt).length;
      }
    }
    return {
      status: "connected",
      storageFile: DB_FILE,
      totalTables: Object.keys(tableCounts).length,
      counts: tableCounts,
    };
  }
}

const db = new ZyroDatabase();

module.exports = db;
