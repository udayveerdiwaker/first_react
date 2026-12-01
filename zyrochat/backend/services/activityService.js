/**
 * Privacy-Safe Activity Telemetry, Presence Heartbeat & Live Admin SSE Stream
 * - Never stores passwords, OTPs, cookies, session tokens, API keys, or private chat text
 * - Throttles presence updates (30s) to avoid excessive DB writes
 */

const crypto = require("crypto");
const mysqlPool = require("../db/mysqlPool");

const presenceThrottle = new Map();
const sseSubscribers = new Set();

const FORBIDDEN_METADATA_KEYS = new Set([
  "password",
  "passwordhash",
  "otp",
  "token",
  "rawtoken",
  "secret",
  "cookie",
  "cookies",
  "apikey",
  "authorization",
  "text",
  "prompt",
  "content",
  "messages",
]);

function sanitizeMetadata(meta) {
  if (!meta || typeof meta !== "object") return {};
  const clean = {};
  for (const [k, v] of Object.entries(meta)) {
    if (FORBIDDEN_METADATA_KEYS.has(String(k).toLowerCase())) continue;
    if (typeof v === "string") {
      clean[k] = v.slice(0, 160);
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      clean[k] = v;
    }
  }
  return clean;
}

function toMysqlUtc(ts = Date.now()) {
  const d = ts instanceof Date ? ts : new Date(Number(ts));
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function subscribeLiveActivity(res) {
  sseSubscribers.add(res);
  res.on("close", () => {
    sseSubscribers.delete(res);
  });
}

function broadcastLiveEvent(evt) {
  if (sseSubscribers.size === 0) return;
  const payload = `data: ${JSON.stringify(evt)}\n\n`;
  for (const res of sseSubscribers) {
    try {
      res.write(payload);
    } catch {
      sseSubscribers.delete(res);
    }
  }
}

async function touchPresence(userId, featureName = "workspace") {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) return;
  if (!mysqlPool.isMysqlReady()) return;

  const now = Date.now();
  const last = presenceThrottle.get(uid) || 0;
  if (now - last < 30_000) return;
  presenceThrottle.set(uid, now);

  try {
    const nowUtc = toMysqlUtc(now);
    await mysqlPool.query(
      `INSERT INTO user_presence (user_id, last_seen_at, last_feature, updated_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         last_seen_at = VALUES(last_seen_at),
         last_feature = COALESCE(VALUES(last_feature), last_feature),
         updated_at = VALUES(updated_at)`,
      [uid, nowUtc, String(featureName || "workspace").slice(0, 64), nowUtc]
    );
  } catch (err) {
    if (!String(err.message || "").includes("doesn't exist")) {
      console.warn("[Presence] Update skipped:", err.message);
    }
  }
}

async function recordActivity({
  userId = null,
  userLabel = null,
  eventType,
  featureName = "general",
  resourceType = null,
  resourceId = null,
  status = "success",
  errorCategory = null,
  requestId = null,
  metadata = {},
}) {
  const uid = Number(userId);
  const nullableUid = Number.isFinite(uid) && uid > 0 ? uid : null;
  const now = Date.now();
  const reqId = requestId || `req-${crypto.randomBytes(6).toString("hex")}`;
  const cleanMeta = sanitizeMetadata(metadata);

  if (nullableUid) {
    void touchPresence(nullableUid, featureName);
  }

  const eventPayload = {
    id: `act-${now}-${Math.random().toString(36).slice(2, 6)}`,
    userId: nullableUid ? String(nullableUid) : null,
    userLabel: userLabel || (nullableUid ? `User #${nullableUid}` : "System"),
    eventType: String(eventType || "unknown").slice(0, 64),
    featureName: String(featureName || "general").slice(0, 64),
    resourceType: resourceType ? String(resourceType).slice(0, 64) : null,
    resourceId: resourceId ? String(resourceId).slice(0, 64) : null,
    status: status === "failed" ? "failed" : "success",
    errorCategory: errorCategory ? String(errorCategory).slice(0, 64) : null,
    requestId: String(reqId).slice(0, 64),
    metadata: cleanMeta,
    createdAt: now,
  };

  broadcastLiveEvent(eventPayload);

  if (!mysqlPool.isMysqlReady()) return eventPayload;

  try {
    const ins = await mysqlPool.query(
      `INSERT INTO user_activity_logs
       (user_id, event_type, feature_name, resource_type, resource_id, status, error_category, request_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nullableUid,
        eventPayload.eventType,
        eventPayload.featureName,
        eventPayload.resourceType,
        eventPayload.resourceId,
        eventPayload.status,
        eventPayload.errorCategory,
        eventPayload.requestId,
        JSON.stringify(cleanMeta),
        toMysqlUtc(now),
      ]
    );
    if (ins?.insertId) {
      eventPayload.id = String(ins.insertId);
    }
  } catch (err) {
    if (!String(err.message || "").includes("doesn't exist")) {
      console.warn("[Activity] Failed to persist user_activity_logs:", err.message);
    }
  }

  return eventPayload;
}

async function purgeExpiredActivity(retentionDays = 90) {
  if (!mysqlPool.isMysqlReady()) return { purged: 0 };
  const safeDays = Math.max(Number(retentionDays) || 90, 7);
  const cutoff = toMysqlUtc(Date.now() - safeDays * 24 * 60 * 60 * 1000);
  try {
    const res = await mysqlPool.query(`DELETE FROM user_activity_logs WHERE created_at < ?`, [cutoff]);
    return { purged: Number(res?.affectedRows || 0) };
  } catch {
    return { purged: 0 };
  }
}

module.exports = {
  sanitizeMetadata,
  subscribeLiveActivity,
  touchPresence,
  recordActivity,
  purgeExpiredActivity,
};
