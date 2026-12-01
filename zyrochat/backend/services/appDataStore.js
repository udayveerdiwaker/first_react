/**
 * Centralized MySQL-backed Application Data Store for ZyroChat
 * - Batched queries (no N+1 loops) and pagination for conversations/messages
 * - Strict per-user ownership checks and transactions
 * - Refuses silent JSON fallback when DB_STRICT=true or MySQL is configured
 */

const mysqlPool = require("../db/mysqlPool");
const localDb = require("../db");

function toMysqlUtc(ts) {
  if (!ts) return null;
  const d = ts instanceof Date ? ts : new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function fromMysqlUtc(val) {
  if (!val) return null;
  if (val instanceof Date) return val.getTime();
  const s = String(val);
  const iso = s.includes("T") ? s : s.replace(" ", "T") + "Z";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

function parseJsonSafe(raw, fallback) {
  if (raw == null) return fallback;
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function toNullableUserId(userId) {
  if (!userId) return null;
  const n = Number(userId);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isMissingTableError(err) {
  return Boolean(err && (err.code === "ER_NO_SUCH_TABLE" || String(err.message || "").includes("doesn't exist")));
}

function mapMessageRow(m) {
  return {
    id: m.id,
    conversationId: m.conversation_id,
    userId: m.user_id != null ? String(m.user_id) : null,
    role: m.role,
    text: m.text || "",
    status: m.status || "completed",
    generationId: m.generation_id || undefined,
    requestId: m.request_id || undefined,
    error: m.error_text || undefined,
    sources: parseJsonSafe(m.sources_json, undefined),
    attachments: parseJsonSafe(m.attachments_json, undefined),
    model: m.model_info || undefined,
    timezone: m.timezone || undefined,
    imageGeneration: parseJsonSafe(m.image_generation_json, undefined),
    createdAt: fromMysqlUtc(m.created_at),
    updatedAt: fromMysqlUtc(m.updated_at),
  };
}

function mapConversationRow(c, messages = []) {
  return {
    id: c.id,
    workspaceId: c.workspace_id,
    userId: c.user_id != null ? String(c.user_id) : null,
    title: c.title,
    metadata: parseJsonSafe(c.metadata_json, {}),
    parentConversationId: c.parent_conversation_id || null,
    branchedFromMessageId: c.branched_from_message_id || null,
    isArchived: Boolean(c.is_archived),
    createdAt: fromMysqlUtc(c.created_at),
    updatedAt: fromMysqlUtc(c.updated_at),
    messages,
  };
}

/* ============================================================================
 * CONVERSATIONS & MESSAGES (Batched queries + Pagination + Search)
 * ==========================================================================*/
async function listUserConversations(userId, { limit = 50, offset = 0, q = "", includeArchived = false } = {}) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const search = typeof q === "string" ? q.trim() : "";

  if (mysqlPool.isMysqlReady()) {
    if (!uid) return [];
    const clauses = ["deleted_at IS NULL", "user_id = ?"];
    const params = [uid];
    if (!includeArchived) {
      clauses.push("is_archived = 0");
    }
    if (search) {
      clauses.push("title LIKE ?");
      params.push(`%${search}%`);
    }

    const convRows = await mysqlPool.query(
      `SELECT * FROM conversations WHERE ${clauses.join(" AND ")} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      [...params, safeLimit, safeOffset]
    );

    if (convRows.length === 0) return [];

    // Single batched query for all messages across returned conversations (eliminates N+1)
    const convIds = convRows.map((c) => c.id);
    const placeholders = convIds.map(() => "?").join(", ");
    const msgRows = await mysqlPool.query(
      `SELECT * FROM messages WHERE conversation_id IN (${placeholders}) AND deleted_at IS NULL ORDER BY created_at ASC`,
      convIds
    );

    const msgMap = new Map();
    for (const m of msgRows) {
      if (!msgMap.has(m.conversation_id)) msgMap.set(m.conversation_id, []);
      msgMap.get(m.conversation_id).push(mapMessageRow(m));
    }

    return convRows.map((c) => mapConversationRow(c, msgMap.get(c.id) || []));
  }

  let all = localDb.table("conversations").find((c) => {
    if (!includeArchived && c.isArchived) return false;
    if (search && !String(c.title || "").toLowerCase().includes(search.toLowerCase())) return false;
    if (!userId) return true;
    return String(c.userId || "") === String(userId);
  });

  all = all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(safeOffset, safeOffset + safeLimit);
  return all.map((c) => ({
    ...c,
    messages: localDb
      .table("messages")
      .find({ conversationId: c.id })
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)),
  }));
}

async function getConversationWithMessages(conversationId, userId = null) {
  mysqlPool.assertMysqlAvailable();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM conversations WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [conversationId]
    );
    const c = rows[0];
    if (!c) return null;
    const uid = toNullableUserId(userId);
    if (!uid || c.user_id == null || Number(c.user_id) !== uid) {
      return { forbidden: true };
    }
    const msgRows = await mysqlPool.query(
      `SELECT * FROM messages WHERE conversation_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`,
      [c.id]
    );
    return mapConversationRow(c, msgRows.map(mapMessageRow));
  }

  const c = localDb.table("conversations").findById(conversationId);
  if (!c) return null;
  if (userId && c.userId && String(c.userId) !== String(userId)) {
    return { forbidden: true };
  }
  const messages = localDb
    .table("messages")
    .find({ conversationId })
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  return { ...c, messages };
}

async function upsertConversation(userId, payload) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  const id = payload.id || `conv-${now}-${Math.random().toString(36).slice(2, 7)}`;

  if (mysqlPool.isMysqlReady()) {
    const existing = await mysqlPool.query(`SELECT id, user_id FROM conversations WHERE id = ? LIMIT 1`, [id]);
    if (existing.length > 0 && uid && existing[0].user_id != null && Number(existing[0].user_id) !== uid) {
      return { forbidden: true };
    }

    await mysqlPool.query(
      `INSERT INTO conversations
       (id, workspace_id, user_id, title, metadata_json, parent_conversation_id, branched_from_message_id, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title = COALESCE(VALUES(title), title),
         metadata_json = COALESCE(VALUES(metadata_json), metadata_json),
         is_archived = VALUES(is_archived),
         updated_at = VALUES(updated_at),
         deleted_at = NULL`,
      [
        id,
        payload.workspaceId || "ws-default",
        uid,
        String(payload.title || "New Chat").slice(0, 255),
        payload.metadata ? JSON.stringify(payload.metadata) : null,
        payload.parentConversationId || null,
        payload.branchedFromMessageId || null,
        payload.isArchived ? 1 : 0,
        toMysqlUtc(payload.createdAt || now),
        toMysqlUtc(now),
      ]
    );
    return getConversationWithMessages(id, userId);
  }

  const existing = localDb.table("conversations").findById(id);
  if (existing && userId && existing.userId && String(existing.userId) !== String(userId)) {
    return { forbidden: true };
  }
  if (existing) {
    return localDb.table("conversations").updateById(id, {
      title: payload.title !== undefined ? payload.title : existing.title,
      isArchived: payload.isArchived !== undefined ? Boolean(payload.isArchived) : existing.isArchived,
      updatedAt: now,
    });
  }
  return localDb.table("conversations").insert({
    id,
    workspaceId: payload.workspaceId || "ws-default",
    userId: userId || "user-default",
    title: payload.title || "New Chat",
    parentConversationId: payload.parentConversationId || null,
    branchedFromMessageId: payload.branchedFromMessageId || null,
    isArchived: Boolean(payload.isArchived),
    createdAt: now,
    updatedAt: now,
  });
}

async function renameOrArchiveConversation(conversationId, userId, { title, isArchived }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const conv = await getConversationWithMessages(conversationId, userId);
    if (!conv) return null;
    if (conv.forbidden) return { forbidden: true };

    await mysqlPool.query(
      `UPDATE conversations
       SET title = COALESCE(?, title),
           is_archived = COALESCE(?, is_archived),
           updated_at = ?
       WHERE id = ? ${uid ? "AND (user_id = ? OR user_id IS NULL)" : ""}`,
      uid
        ? [
            title !== undefined ? String(title).slice(0, 255) : null,
            isArchived !== undefined ? (isArchived ? 1 : 0) : null,
            toMysqlUtc(now),
            conversationId,
            uid,
          ]
        : [
            title !== undefined ? String(title).slice(0, 255) : null,
            isArchived !== undefined ? (isArchived ? 1 : 0) : null,
            toMysqlUtc(now),
            conversationId,
          ]
    );
    return getConversationWithMessages(conversationId, userId);
  }

  const conv = localDb.table("conversations").findById(conversationId);
  if (!conv) return null;
  if (userId && conv.userId && String(conv.userId) !== String(userId)) {
    return { forbidden: true };
  }
  return localDb.table("conversations").updateById(conversationId, {
    ...(title !== undefined ? { title } : {}),
    ...(isArchived !== undefined ? { isArchived: Boolean(isArchived) } : {}),
    updatedAt: now,
  });
}

async function upsertMessage(userId, msg) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  const msgId = msg.id || `msg-${now}-${Math.random().toString(36).slice(2, 7)}`;

  if (mysqlPool.isMysqlReady()) {
    const conv = await getConversationWithMessages(msg.conversationId, userId);
    if (!conv) return null;
    if (conv.forbidden) return { forbidden: true };

    await mysqlPool.query(
      `INSERT INTO messages
       (id, conversation_id, user_id, role, text, status, generation_id, request_id, error_text, sources_json, attachments_json, model_info, timezone, image_generation_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         text = VALUES(text),
         status = VALUES(status),
         error_text = VALUES(error_text),
         sources_json = VALUES(sources_json),
         attachments_json = VALUES(attachments_json),
         image_generation_json = VALUES(image_generation_json),
         updated_at = VALUES(updated_at)`,
      [
        msgId,
        msg.conversationId,
        uid,
        String(msg.role || "user").slice(0, 32),
        msg.text != null ? String(msg.text) : "",
        String(msg.status || "completed").slice(0, 32),
        msg.generationId || null,
        msg.requestId || null,
        msg.error || null,
        msg.sources ? JSON.stringify(msg.sources) : null,
        msg.attachments ? JSON.stringify(msg.attachments) : null,
        msg.model || null,
        msg.timezone || null,
        msg.imageGeneration ? JSON.stringify(msg.imageGeneration) : null,
        toMysqlUtc(msg.createdAt || now),
        toMysqlUtc(now),
      ]
    );
    await mysqlPool.query(`UPDATE conversations SET updated_at = ? WHERE id = ?`, [
      toMysqlUtc(now),
      msg.conversationId,
    ]);
    const rows = await mysqlPool.query(`SELECT * FROM messages WHERE id = ? LIMIT 1`, [msgId]);
    return rows[0] ? mapMessageRow(rows[0]) : null;
  }

  return localDb.table("messages").insert({ ...msg, id: msgId, userId: userId || "user-default", createdAt: msg.createdAt || now, updatedAt: now });
}

async function updateMessage(messageId, userId, { text, status }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(`SELECT * FROM messages WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [messageId]);
    const m = rows[0];
    if (!m) return null;
    if (uid && m.user_id != null && Number(m.user_id) !== uid) {
      return { forbidden: true };
    }
    await mysqlPool.query(
      `UPDATE messages SET text = COALESCE(?, text), status = COALESCE(?, status), updated_at = ? WHERE id = ?`,
      [text !== undefined ? String(text) : null, status !== undefined ? String(status) : null, toMysqlUtc(now), messageId]
    );
    const updated = await mysqlPool.query(`SELECT * FROM messages WHERE id = ? LIMIT 1`, [messageId]);
    return updated[0] ? mapMessageRow(updated[0]) : null;
  }

  const m = localDb.table("messages").findById(messageId);
  if (!m) return null;
  if (userId && m.userId && String(m.userId) !== String(userId)) {
    return { forbidden: true };
  }
  return localDb.table("messages").updateById(messageId, {
    ...(text !== undefined ? { text } : {}),
    ...(status !== undefined ? { status } : {}),
    updatedAt: now,
  });
}

async function deleteMessage(messageId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(`SELECT * FROM messages WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [messageId]);
    const m = rows[0];
    if (!m) return { found: false };
    if (uid && m.user_id != null && Number(m.user_id) !== uid) {
      return { forbidden: true };
    }
    await mysqlPool.query(`UPDATE messages SET deleted_at = ? WHERE id = ?`, [toMysqlUtc(now), messageId]);
    return { found: true };
  }

  const m = localDb.table("messages").findById(messageId);
  if (!m) return { found: false };
  if (userId && m.userId && String(m.userId) !== String(userId)) {
    return { forbidden: true };
  }
  localDb.table("messages").delete(messageId);
  return { found: true };
}

async function syncConversationsForUser(userId, chats) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();

  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      for (const chat of chats) {
        if (!chat || !chat.id) continue;
        const [existingRows] = await conn.execute(
          `SELECT id, user_id FROM conversations WHERE id = ? LIMIT 1`,
          [chat.id]
        );
        if (existingRows.length > 0 && uid && existingRows[0].user_id != null && Number(existingRows[0].user_id) !== uid) {
          continue;
        }

        const cCreated = toMysqlUtc(chat.createdAt || now);
        const cUpdated = toMysqlUtc(chat.updatedAt || now);
        await conn.execute(
          `INSERT INTO conversations
           (id, workspace_id, user_id, title, metadata_json, parent_conversation_id, branched_from_message_id, is_archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             workspace_id = VALUES(workspace_id),
             metadata_json = VALUES(metadata_json),
             is_archived = VALUES(is_archived),
             updated_at = VALUES(updated_at),
             deleted_at = NULL`,
          [
            String(chat.id),
            chat.workspaceId || "ws-default",
            uid,
            String(chat.title || "New Conversation").slice(0, 255),
            JSON.stringify({ pinned: Boolean(chat.pinned), projectId: chat.projectId || null }),
            chat.parentConversationId || null,
            chat.branchedFromMessageId || null,
            chat.isArchived ? 1 : 0,
            cCreated,
            cUpdated,
          ]
        );

        const msgs = Array.isArray(chat.messages) ? chat.messages : [];
        for (const msg of msgs) {
          if (!msg || !msg.id) continue;
          await conn.execute(
            `INSERT INTO messages
             (id, conversation_id, user_id, role, text, status, generation_id, request_id, error_text, sources_json, attachments_json, model_info, timezone, image_generation_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               text = VALUES(text),
               status = VALUES(status),
               error_text = VALUES(error_text),
               sources_json = VALUES(sources_json),
               attachments_json = VALUES(attachments_json),
               image_generation_json = VALUES(image_generation_json),
               updated_at = VALUES(updated_at)`,
            [
              String(msg.id),
              String(chat.id),
              uid,
              String(msg.role || "user").slice(0, 32),
              msg.text != null ? String(msg.text) : "",
              String(msg.status || "completed").slice(0, 32),
              msg.generationId || null,
              msg.requestId || null,
              msg.error || null,
              msg.sources ? JSON.stringify(msg.sources) : null,
              msg.attachments ? JSON.stringify(msg.attachments) : null,
              msg.model || null,
              msg.timezone || null,
              msg.imageGeneration ? JSON.stringify(msg.imageGeneration) : null,
              toMysqlUtc(msg.createdAt || now),
              toMysqlUtc(msg.updatedAt || now),
            ]
          );
        }
      }
    });
    return;
  }

  for (const chat of chats) {
    if (!chat || !chat.id) continue;
    const existing = localDb.table("conversations").findById(chat.id);
    if (existing && userId && existing.userId && String(existing.userId) !== String(userId)) {
      continue;
    }
    if (existing) {
      localDb.table("conversations").updateById(chat.id, {
        title: chat.title || existing.title,
        workspaceId: chat.workspaceId || existing.workspaceId,
        updatedAt: chat.updatedAt || now,
      });
    } else {
      localDb.table("conversations").insert({
        id: chat.id,
        workspaceId: chat.workspaceId || "ws-default",
        userId: userId || "user-default",
        title: chat.title || "New Conversation",
        createdAt: chat.createdAt || now,
        updatedAt: chat.updatedAt || now,
      });
    }
    const msgs = Array.isArray(chat.messages) ? chat.messages : [];
    for (const msg of msgs) {
      if (!msg || !msg.id) continue;
      const existingMsg = localDb.table("messages").findById(msg.id);
      if (existingMsg) {
        localDb.table("messages").updateById(msg.id, { ...msg, conversationId: chat.id });
      } else {
        localDb.table("messages").insert({ ...msg, conversationId: chat.id });
      }
    }
  }
}

async function deleteConversation(conversationId, userId = null) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const conv = await getConversationWithMessages(conversationId, userId);
    if (!conv) return { found: false };
    if (conv.forbidden) return { forbidden: true };
    await mysqlPool.query(
      `UPDATE conversations SET deleted_at = ? WHERE id = ? ${uid ? "AND (user_id = ? OR user_id IS NULL)" : ""}`,
      uid ? [toMysqlUtc(now), conversationId, uid] : [toMysqlUtc(now), conversationId]
    );
    return { found: true };
  }

  const conv = localDb.table("conversations").findById(conversationId);
  if (!conv) return { found: false };
  if (userId && conv.userId && String(conv.userId) !== String(userId)) {
    return { forbidden: true };
  }
  localDb.table("conversations").delete(conversationId);
  localDb.table("messages").deleteWhere({ conversationId });
  return { found: true };
}

async function clearUserConversations(userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    if (uid) {
      await mysqlPool.query(
        `UPDATE conversations SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL`,
        [toMysqlUtc(now), uid]
      );
    }
    return;
  }
  const convs = localDb.table("conversations").find((c) => !userId || String(c.userId) === String(userId));
  for (const c of convs) {
    localDb.table("conversations").delete(c.id);
    localDb.table("messages").deleteWhere({ conversationId: c.id });
  }
}

/* ============================================================================
 * WORKSPACES & PROJECTS
 * ==========================================================================*/
async function listUserWorkspaces(userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (mysqlPool.isMysqlReady()) {
    const rows = uid
      ? await mysqlPool.query(
          `SELECT DISTINCT w.* FROM workspaces w
           LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.deleted_at IS NULL
           WHERE w.deleted_at IS NULL AND (w.owner_id = ? OR wm.user_id = ? OR w.is_default = 1)
           ORDER BY w.is_default DESC, w.created_at ASC`,
          [uid, uid]
        )
      : await mysqlPool.query(
          `SELECT * FROM workspaces WHERE deleted_at IS NULL AND is_default = 1 ORDER BY created_at ASC`
        );
    return rows.map((w) => ({
      id: w.id,
      name: w.name,
      description: w.description || "",
      ownerId: w.owner_id != null ? String(w.owner_id) : null,
      settings: parseJsonSafe(w.settings_json, {}),
      isDefault: Boolean(w.is_default),
      createdAt: fromMysqlUtc(w.created_at),
      updatedAt: fromMysqlUtc(w.updated_at),
    }));
  }

  return localDb.table("workspaces").find((w) => !userId || w.ownerId === userId || w.isDefault);
}

async function createWorkspace({ id, name, description, ownerId, settings = {} }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(ownerId);
  const now = Date.now();
  const wsId = id || `ws-${now}-${Math.random().toString(36).slice(2, 6)}`;

  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.withTransaction(async (conn) => {
      await conn.execute(
        `INSERT INTO workspaces (id, name, description, owner_id, settings_json, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [wsId, name, description || "", uid, JSON.stringify(settings), toMysqlUtc(now), toMysqlUtc(now)]
      );
      if (uid) {
        await conn.execute(
          `INSERT INTO workspace_members (id, workspace_id, user_id, role, created_at)
           VALUES (?, ?, ?, 'owner', ?)`,
          [`wm-${now}-${Math.random().toString(36).slice(2, 6)}`, wsId, uid, toMysqlUtc(now)]
        );
      }
    });
    return {
      id: wsId,
      name,
      description: description || "",
      ownerId: uid != null ? String(uid) : null,
      settings,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  const ws = localDb.table("workspaces").insert({
    id: wsId,
    name,
    description: description || "",
    ownerId: ownerId || "user-default",
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  });
  localDb.table("workspace_members").insert({
    workspaceId: ws.id,
    userId: ownerId || "user-default",
    role: "owner",
  });
  return ws;
}

async function updateWorkspace(workspaceId, userId, { name, description, settings }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(`SELECT * FROM workspaces WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [workspaceId]);
    const ws = rows[0];
    if (!ws) return null;
    if (uid && ws.owner_id != null && Number(ws.owner_id) !== uid) {
      return { forbidden: true };
    }
    await mysqlPool.query(
      `UPDATE workspaces
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           settings_json = COALESCE(?, settings_json),
           updated_at = ?
       WHERE id = ?`,
      [
        name !== undefined ? String(name).slice(0, 150) : null,
        description !== undefined ? String(description) : null,
        settings !== undefined ? JSON.stringify(settings) : null,
        toMysqlUtc(now),
        workspaceId,
      ]
    );
    const updated = await mysqlPool.query(`SELECT * FROM workspaces WHERE id = ? LIMIT 1`, [workspaceId]);
    const w = updated[0];
    return {
      id: w.id,
      name: w.name,
      description: w.description || "",
      ownerId: w.owner_id != null ? String(w.owner_id) : null,
      settings: parseJsonSafe(w.settings_json, {}),
      isDefault: Boolean(w.is_default),
      createdAt: fromMysqlUtc(w.created_at),
      updatedAt: fromMysqlUtc(w.updated_at),
    };
  }
  const ws = localDb.table("workspaces").findById(workspaceId);
  if (!ws) return null;
  if (userId && ws.ownerId && String(ws.ownerId) !== String(userId)) return { forbidden: true };
  return localDb.table("workspaces").updateById(workspaceId, {
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    updatedAt: now,
  });
}

async function deleteWorkspace(workspaceId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(`SELECT * FROM workspaces WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [workspaceId]);
    const ws = rows[0];
    if (!ws) return { found: false };
    if (ws.is_default) return { forbidden: true, reason: "Cannot delete default workspace." };
    if (uid && ws.owner_id != null && Number(ws.owner_id) !== uid) return { forbidden: true };
    await mysqlPool.query(`UPDATE workspaces SET deleted_at = ? WHERE id = ?`, [toMysqlUtc(now), workspaceId]);
    return { found: true };
  }
  const ws = localDb.table("workspaces").findById(workspaceId);
  if (!ws) return { found: false };
  if (userId && ws.ownerId && String(ws.ownerId) !== String(userId)) return { forbidden: true };
  localDb.table("workspaces").delete(workspaceId);
  return { found: true };
}

async function listUserProjects(userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (mysqlPool.isMysqlReady()) {
    const rows = uid
      ? await mysqlPool.query(
          `SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC`,
          [uid]
        )
      : [];
    return rows.map((p) => ({
      id: p.id,
      workspaceId: p.workspace_id,
      userId: p.user_id != null ? String(p.user_id) : null,
      name: p.name,
      description: p.description || "",
      instructions: p.instructions || "",
      metadata: parseJsonSafe(p.metadata_json, {}),
      createdAt: fromMysqlUtc(p.created_at),
      updatedAt: fromMysqlUtc(p.updated_at),
    }));
  }
  return localDb.table("projects").find((p) => !userId || String(p.userId) === String(userId));
}

async function upsertProject({ id, userId, workspaceId = "ws-default", name, description = "", instructions = "", metadata = {} }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  const projId = id || `proj-${now}`;
  if (mysqlPool.isMysqlReady()) {
    const existing = await mysqlPool.query(`SELECT id, user_id FROM projects WHERE id = ? LIMIT 1`, [projId]);
    if (existing.length > 0 && uid && existing[0].user_id != null && Number(existing[0].user_id) !== uid) {
      return { forbidden: true };
    }
    await mysqlPool.query(
      `INSERT INTO projects (id, workspace_id, user_id, name, description, instructions, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         description = VALUES(description),
         instructions = VALUES(instructions),
         metadata_json = VALUES(metadata_json),
         updated_at = VALUES(updated_at),
         deleted_at = NULL`,
      [
        projId,
        workspaceId,
        uid,
        String(name).slice(0, 150),
        description,
        instructions,
        JSON.stringify(metadata),
        toMysqlUtc(now),
        toMysqlUtc(now),
      ]
    );
    return { id: projId, workspaceId, userId: uid ? String(uid) : null, name, description, instructions, metadata, createdAt: now, updatedAt: now };
  }
  const existing = localDb.table("projects").findById(projId);
  if (existing) {
    return localDb.table("projects").updateById(projId, { name, description, instructions, updatedAt: now });
  }
  return localDb.table("projects").insert({
    id: projId,
    workspaceId,
    userId: userId || "user-default",
    name,
    description,
    instructions,
    createdAt: now,
    updatedAt: now,
  });
}

async function deleteProject(projectId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(`SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1`, [projectId]);
    const p = rows[0];
    if (!p) return { found: false };
    if (uid && p.user_id != null && Number(p.user_id) !== uid) return { forbidden: true };
    await mysqlPool.query(`UPDATE projects SET deleted_at = ? WHERE id = ?`, [toMysqlUtc(now), projectId]);
    return { found: true };
  }
  const p = localDb.table("projects").findById(projectId);
  if (!p) return { found: false };
  if (userId && p.userId && String(p.userId) !== String(userId)) return { forbidden: true };
  localDb.table("projects").delete(projectId);
  return { found: true };
}

/* ============================================================================
 * IMAGE GENERATIONS & UPLOADED FILES
 * ==========================================================================*/
function mapImageRow(r) {
  return {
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
    metadata: parseJsonSafe(r.metadata_json, {}),
    createdAt: fromMysqlUtc(r.created_at),
    completedAt: fromMysqlUtc(r.completed_at),
  };
}

async function listUserImageGenerations(userId, limit = 100) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (mysqlPool.isMysqlReady()) {
    const rows = uid
      ? await mysqlPool.query(
          `SELECT * FROM image_generations WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT ?`,
          [uid, Number(limit)]
        )
      : await mysqlPool.query(
          `SELECT * FROM image_generations WHERE user_id IS NULL AND deleted_at IS NULL ORDER BY created_at DESC LIMIT ?`,
          [Number(limit)]
        );
    return rows.map(mapImageRow);
  }
  return localDb
    .table("image_generations")
    .find((img) => !userId || String(img.userId || "") === String(userId))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, limit);
}

async function createImageGeneration(record) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(record.userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO image_generations
       (id, user_id, workspace_id, conversation_id, message_id, generation_id, provider, model, prompt, revised_prompt, aspect_ratio, quality, style, status, image_url, local_path, mime_type, metadata_json, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        uid,
        record.workspaceId || "ws-default",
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
        toMysqlUtc(record.createdAt || now),
        toMysqlUtc(record.completedAt || now),
      ]
    );
    return record;
  }
  return localDb.table("image_generations").insert(record);
}

async function createUploadedFile({ id, userId, conversationId = null, originalFilename, mimeType, fileSize, storagePath }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  const fileId = id || `file-${now}-${Math.random().toString(36).slice(2, 7)}`;
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO uploaded_files (id, user_id, conversation_id, original_filename, mime_type, file_size, storage_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [fileId, uid, conversationId, originalFilename, mimeType || null, Number(fileSize || 0), storagePath, toMysqlUtc(now)]
    );
    return { id: fileId, userId: uid ? String(uid) : null, conversationId, originalFilename, mimeType, fileSize, storagePath, createdAt: now };
  }
  return localDb.table("app_records").insert({ id: fileId, collectionName: "uploaded_files", userId, conversationId, originalFilename, mimeType, fileSize, storagePath, createdAt: now });
}

async function listUserFiles(userId, limit = 100) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (mysqlPool.isMysqlReady()) {
    const rows = uid
      ? await mysqlPool.query(
          `SELECT * FROM uploaded_files WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT ?`,
          [uid, Number(limit)]
        )
      : [];
    return rows.map((f) => ({
      id: f.id,
      userId: f.user_id != null ? String(f.user_id) : null,
      conversationId: f.conversation_id,
      originalFilename: f.original_filename,
      mimeType: f.mime_type,
      fileSize: Number(f.file_size),
      storagePath: f.storage_path,
      createdAt: fromMysqlUtc(f.created_at),
    }));
  }
  return [];
}

async function getUploadedFileById(fileId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (mysqlPool.isMysqlReady()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM uploaded_files WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
      [fileId]
    );
    const f = rows[0];
    if (!f) return null;
    if (uid && f.user_id != null && Number(f.user_id) !== uid) {
      return { forbidden: true };
    }
    return {
      id: f.id,
      userId: f.user_id != null ? String(f.user_id) : null,
      conversationId: f.conversation_id,
      originalFilename: f.original_filename,
      mimeType: f.mime_type,
      fileSize: Number(f.file_size),
      storagePath: f.storage_path,
      createdAt: fromMysqlUtc(f.created_at),
    };
  }
  return null;
}

async function deleteUploadedFile(fileId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const f = await getUploadedFileById(fileId, userId);
    if (!f) return { found: false };
    if (f.forbidden) return { forbidden: true };
    await mysqlPool.query(
      `UPDATE uploaded_files SET deleted_at = ? WHERE id = ? ${uid ? "AND user_id = ?" : ""}`,
      uid ? [toMysqlUtc(now), fileId, uid] : [toMysqlUtc(now), fileId]
    );
    return { found: true, file: f };
  }
  return { found: false };
}

/* ============================================================================
 * USER PREFERENCES & CLEANUP
 * ==========================================================================*/
async function getUserPreferences(userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return null;
  if (mysqlPool.isMysqlReady()) {
    try {
      const rows = await mysqlPool.query(`SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1`, [uid]);
      if (rows.length === 0) return null;
      const p = rows[0];
      return {
        userId: String(p.user_id),
        theme: p.theme,
        density: p.density,
        defaultModel: p.default_model,
        defaultWorkspaceId: p.default_workspace_id,
        speechVoice: p.speech_voice,
        speechRate: Number(p.speech_rate),
        autoRead: Boolean(p.auto_read),
        extra: parseJsonSafe(p.preferences_json, {}),
        updatedAt: fromMysqlUtc(p.updated_at),
      };
    } catch (err) {
      if (isMissingTableError(err)) {
        console.warn("[MySQL] user_preferences table missing; run node backend/db/migrations/002_app_data_schema.js");
        return null;
      }
      throw err;
    }
  }
  return null;
}

async function saveUserPreferences(userId, prefs = {}) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return null;
  const now = Date.now();
  if (mysqlPool.isMysqlReady()) {
    const existing = await getUserPreferences(uid).catch(() => null);
    const mergedExtra = {
      ...(existing?.extra || {}),
      ...(prefs.extra && typeof prefs.extra === "object" ? prefs.extra : {}),
    };
    await mysqlPool.query(
      `INSERT INTO user_preferences
       (user_id, theme, density, default_model, default_workspace_id, speech_voice, speech_rate, auto_read, preferences_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         theme = VALUES(theme),
         density = VALUES(density),
         default_model = VALUES(default_model),
         default_workspace_id = VALUES(default_workspace_id),
         speech_voice = VALUES(speech_voice),
         speech_rate = VALUES(speech_rate),
         auto_read = VALUES(auto_read),
         preferences_json = VALUES(preferences_json),
         updated_at = VALUES(updated_at)`,
      [
        uid,
        String(prefs.theme ?? existing?.theme ?? "dark").slice(0, 20),
        String(prefs.density ?? existing?.density ?? "comfortable").slice(0, 20),
        prefs.defaultModel !== undefined
          ? prefs.defaultModel
            ? String(prefs.defaultModel).slice(0, 120)
            : null
          : existing?.defaultModel || null,
        prefs.defaultWorkspaceId !== undefined
          ? prefs.defaultWorkspaceId
            ? String(prefs.defaultWorkspaceId).slice(0, 64)
            : null
          : existing?.defaultWorkspaceId || null,
        prefs.speechVoice !== undefined
          ? prefs.speechVoice
            ? String(prefs.speechVoice).slice(0, 150)
            : null
          : existing?.speechVoice || null,
        Number(prefs.speechRate ?? existing?.speechRate ?? 1.0),
        (prefs.autoRead !== undefined ? prefs.autoRead : existing?.autoRead) ? 1 : 0,
        JSON.stringify(mergedExtra),
        toMysqlUtc(now),
      ]
    );
    return getUserPreferences(uid);
  }
  return { userId: String(uid), ...prefs, updatedAt: now };
}

/* ============================================================================
 * USER MEMORIES & CUSTOM PROMPTS
 * ==========================================================================*/
async function listUserMemories(userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return [];
  if (mysqlPool.isMysqlReady()) {
    try {
      const rows = await mysqlPool.query(
        `SELECT * FROM user_memories WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
        [uid]
      );
      return rows.map((r) => ({
        id: r.id,
        userId: String(r.user_id),
        content: r.content,
        category: r.category,
        createdAt: fromMysqlUtc(r.created_at),
        updatedAt: fromMysqlUtc(r.updated_at),
      }));
    } catch (err) {
      if (isMissingTableError(err)) {
        console.warn("[MySQL] user_memories table missing; run node backend/db/migrations/002_app_data_schema.js");
        return [];
      }
      throw err;
    }
  }
  return [];
}

async function upsertMemory(userId, { id, content, category = "preference" }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return null;
  const now = Date.now();
  const memId = id || `mem-${now}-${Math.random().toString(36).slice(2, 6)}`;
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO user_memories (id, user_id, content, category, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         content = VALUES(content),
         category = VALUES(category),
         updated_at = VALUES(updated_at),
         deleted_at = NULL`,
      [memId, uid, String(content), String(category).slice(0, 32), toMysqlUtc(now), toMysqlUtc(now)]
    );
    return { id: memId, userId: String(uid), content, category, createdAt: now, updatedAt: now };
  }
  return { id: memId, userId: String(uid), content, category, createdAt: now, updatedAt: now };
}

async function deleteMemory(memoryId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return { found: false };
  if (mysqlPool.isMysqlReady()) {
    const [res] = [
      await mysqlPool.query(
        `UPDATE user_memories SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
        [toMysqlUtc(Date.now()), memoryId, uid]
      ),
    ];
    return { found: Number(res?.affectedRows || 0) > 0 };
  }
  return { found: true };
}

async function listUserPrompts(userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return [];
  if (mysqlPool.isMysqlReady()) {
    try {
      const rows = await mysqlPool.query(
        `SELECT * FROM user_prompts WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC`,
        [uid]
      );
      return rows.map((r) => ({
        id: r.id,
        userId: String(r.user_id),
        title: r.title,
        prompt: r.prompt,
        category: r.category,
        tags: parseJsonSafe(r.tags_json, []),
        createdAt: fromMysqlUtc(r.created_at),
        updatedAt: fromMysqlUtc(r.updated_at),
      }));
    } catch (err) {
      if (isMissingTableError(err)) {
        console.warn("[MySQL] user_prompts table missing; run node backend/db/migrations/002_app_data_schema.js");
        return [];
      }
      throw err;
    }
  }
  return [];
}

async function upsertPrompt(userId, { id, title, prompt, category = "Custom", tags = [] }) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return null;
  const now = Date.now();
  const promptId = id || `prm-${now}-${Math.random().toString(36).slice(2, 6)}`;
  if (mysqlPool.isMysqlReady()) {
    await mysqlPool.query(
      `INSERT INTO user_prompts (id, user_id, title, prompt, category, tags_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title = VALUES(title),
         prompt = VALUES(prompt),
         category = VALUES(category),
         tags_json = VALUES(tags_json),
         updated_at = VALUES(updated_at),
         deleted_at = NULL`,
      [
        promptId,
        uid,
        String(title).slice(0, 150),
        String(prompt),
        String(category).slice(0, 64),
        JSON.stringify(Array.isArray(tags) ? tags : []),
        toMysqlUtc(now),
        toMysqlUtc(now),
      ]
    );
    return { id: promptId, userId: String(uid), title, prompt, category, tags, createdAt: now, updatedAt: now };
  }
  return { id: promptId, userId: String(uid), title, prompt, category, tags, createdAt: now, updatedAt: now };
}

async function deletePrompt(promptId, userId) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (!uid) return { found: false };
  if (mysqlPool.isMysqlReady()) {
    const res = await mysqlPool.query(
      `UPDATE user_prompts SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [toMysqlUtc(Date.now()), promptId, uid]
    );
    return { found: Number(res?.affectedRows || 0) > 0 };
  }
  return { found: true };
}

async function listConversationBranches(parentConversationId, userId = null) {
  mysqlPool.assertMysqlAvailable();
  const uid = toNullableUserId(userId);
  if (mysqlPool.isMysqlReady()) {
    const rows = uid
      ? await mysqlPool.query(
          `SELECT * FROM conversations WHERE parent_conversation_id = ? AND user_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`,
          [parentConversationId, uid]
        )
      : await mysqlPool.query(
          `SELECT * FROM conversations WHERE parent_conversation_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`,
          [parentConversationId]
        );
    return rows.map((c) => mapConversationRow(c, []));
  }
  return localDb.table("conversations").find({ parentConversationId });
}

async function cleanupExpiredRecords() {
  if (!mysqlPool.isMysqlReady()) return { cleaned: 0 };
  const cutoff = toMysqlUtc(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [sRes] = await Promise.all([
    mysqlPool.query(`DELETE FROM user_sessions WHERE expires_at < ?`, [cutoff]),
    mysqlPool.query(`DELETE FROM email_verification_tokens WHERE expires_at < ?`, [cutoff]),
    mysqlPool.query(`DELETE FROM password_reset_tokens WHERE expires_at < ?`, [cutoff]),
  ]);
  return { cleaned: Number(sRes?.affectedRows || 0) };
}

module.exports = {
  listUserConversations,
  getConversationWithMessages,
  upsertConversation,
  renameOrArchiveConversation,
  upsertMessage,
  updateMessage,
  deleteMessage,
  syncConversationsForUser,
  deleteConversation,
  clearUserConversations,
  listUserWorkspaces,
  createWorkspace,
  updateWorkspace,
  deleteWorkspace,
  listUserProjects,
  upsertProject,
  deleteProject,
  listUserImageGenerations,
  createImageGeneration,
  createUploadedFile,
  listUserFiles,
  getUploadedFileById,
  deleteUploadedFile,
  getUserPreferences,
  saveUserPreferences,
  listUserMemories,
  upsertMemory,
  deleteMemory,
  listUserPrompts,
  upsertPrompt,
  deletePrompt,
  listConversationBranches,
  cleanupExpiredRecords,
};
