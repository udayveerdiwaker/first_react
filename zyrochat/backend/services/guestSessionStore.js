/**
 * Server-Side Guest Free Trial Session Store (MySQL-backed with in-memory test fallback)
 */

const crypto = require("crypto");
const mysqlPool = require("../db/mysqlPool");
const { hashToken } = require("../utils/cryptoSecurity");
const {
  GUEST_CHAT_LIMIT,
  GUEST_IMAGE_LIMIT,
  GUEST_TRIAL_DURATION_MINUTES,
  GUEST_TRIAL_DURATION_MS,
  GUEST_COOKIE_NAME,
  GUEST_SESSION_TTL_MS,
} = require("../config/guestTrial");

// In-memory fallback for non-MySQL test environments
const memoryGuestSessions = new Map();

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    tokenHash: row.token_hash ?? row.tokenHash,
    ipAddress: row.ip_address ?? row.ipAddress ?? null,
    userAgent: row.user_agent ?? row.userAgent ?? null,
    chatCount: Number(row.chat_count ?? row.chatCount ?? 0),
    imageCount: Number(row.image_count ?? row.imageCount ?? 0),
    firstInteractionAt: row.first_interaction_at != null ? Number(row.first_interaction_at) : (row.firstInteractionAt ?? null),
    trialExpiresAt: row.trial_expires_at != null ? Number(row.trial_expires_at) : (row.trialExpiresAt ?? null),
    lastActivityAt: Number(row.last_activity_at ?? row.lastActivityAt ?? Date.now()),
    createdAt: Number(row.created_at ?? row.createdAt ?? Date.now()),
    convertedUserId: row.converted_user_id ?? row.convertedUserId ?? null,
  };
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return cookies;
  for (const pair of cookieHeader.split(";")) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function setGuestCookie(res, rawToken) {
  if (!res || typeof res.cookie !== "function") return;
  res.cookie(GUEST_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: GUEST_SESSION_TTL_MS,
  });
}

async function useMysql() {
  if (mysqlPool.isMysqlReady()) return true;
  if (mysqlPool.isMysqlConfigured()) {
    return await mysqlPool.ensureMysqlConnection();
  }
  return false;
}

async function findByTokenHash(tokenHash) {
  if (!tokenHash) return null;
  if (await useMysql()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM guest_sessions WHERE token_hash = ? LIMIT 1`,
      [tokenHash]
    );
    return rows.length ? mapRow(rows[0]) : null;
  }
  for (const s of memoryGuestSessions.values()) {
    if (s.tokenHash === tokenHash) return { ...s };
  }
  return null;
}

async function findById(id) {
  if (!id) return null;
  if (await useMysql()) {
    const rows = await mysqlPool.query(
      `SELECT * FROM guest_sessions WHERE id = ? LIMIT 1`,
      [id]
    );
    return rows.length ? mapRow(rows[0]) : null;
  }
  const s = memoryGuestSessions.get(id);
  return s ? { ...s } : null;
}

async function createGuestSession({ ipAddress, userAgent }) {
  const id = `guest-${crypto.randomUUID()}`;
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const safeIp = ipAddress ? String(ipAddress).slice(0, 64) : null;
  const safeUa = userAgent ? String(userAgent).slice(0, 255) : null;

  if (await useMysql()) {
    await mysqlPool.query(
      `INSERT INTO guest_sessions
        (id, token_hash, ip_address, user_agent, chat_count, image_count, first_interaction_at, trial_expires_at, last_activity_at, created_at)
       VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, ?, ?)`,
      [id, tokenHash, safeIp, safeUa, now, now]
    );
  } else {
    memoryGuestSessions.set(id, {
      id,
      tokenHash,
      ipAddress: safeIp,
      userAgent: safeUa,
      chatCount: 0,
      imageCount: 0,
      firstInteractionAt: null,
      trialExpiresAt: null,
      lastActivityAt: now,
      createdAt: now,
      convertedUserId: null,
    });
  }

  const session = await findById(id);
  return { session, rawToken };
}

async function findOrCreateGuestSession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const existingToken = cookies[GUEST_COOKIE_NAME];
  if (existingToken && typeof existingToken === "string" && existingToken.length >= 32) {
    const tokenHash = hashToken(existingToken);
    const existing = await findByTokenHash(tokenHash);
    if (existing) {
      return existing;
    }
  }

  const ipAddress = req.ip || req.socket?.remoteAddress || null;
  const userAgent = req.headers["user-agent"] || null;
  const { session, rawToken } = await createGuestSession({ ipAddress, userAgent });
  setGuestCookie(res, rawToken);
  return session;
}

function getGuestStatusPayload(session) {
  const now = Date.now();
  const chatUsed = Number(session?.chatCount || 0);
  const imageUsed = Number(session?.imageCount || 0);
  const firstInteractionAt = session?.firstInteractionAt ?? null;
  const trialExpiresAt = session?.trialExpiresAt ?? null;
  const trialExpired = Boolean(trialExpiresAt && now > trialExpiresAt);

  return {
    guestId: session?.id || null,
    chatUsed,
    chatLimit: GUEST_CHAT_LIMIT,
    chatRemaining: trialExpired ? 0 : Math.max(0, GUEST_CHAT_LIMIT - chatUsed),
    imageUsed,
    imageLimit: GUEST_IMAGE_LIMIT,
    imageRemaining: trialExpired ? 0 : Math.max(0, GUEST_IMAGE_LIMIT - imageUsed),
    trialDurationMinutes: GUEST_TRIAL_DURATION_MINUTES,
    firstInteractionAt,
    trialExpiresAt,
    trialExpired,
    chatLimitReached: trialExpired || chatUsed >= GUEST_CHAT_LIMIT,
    imageLimitReached: trialExpired || imageUsed >= GUEST_IMAGE_LIMIT,
    limitReached: trialExpired || (chatUsed >= GUEST_CHAT_LIMIT && imageUsed >= GUEST_IMAGE_LIMIT),
  };
}

function checkGuestQuota(session, type) {
  const status = getGuestStatusPayload(session);
  if (status.trialExpired) {
    return {
      allowed: false,
      code: "GUEST_TRIAL_EXPIRED",
      limitType: type,
      message:
        "You've reached your free guest limit. Create a free ZyroChat account to continue using AI Chat and Image Generation.",
      guestUsage: status,
    };
  }
  if (type === "chat" && status.chatUsed >= status.chatLimit) {
    return {
      allowed: false,
      code: "GUEST_LIMIT_REACHED",
      limitType: "chat",
      message:
        "You've reached your free guest limit. Create a free ZyroChat account to continue using AI Chat and Image Generation.",
      guestUsage: status,
    };
  }
  if (type === "image" && status.imageUsed >= status.imageLimit) {
    return {
      allowed: false,
      code: "GUEST_LIMIT_REACHED",
      limitType: "image",
      message:
        "You've reached your free guest limit. Create a free ZyroChat account to continue using AI Chat and Image Generation.",
      guestUsage: status,
    };
  }
  return { allowed: true, guestUsage: status };
}

async function recordGuestSuccess(sessionId, type) {
  if (!sessionId) return null;
  const now = Date.now();
  const expiresAt = now + GUEST_TRIAL_DURATION_MS;
  const col = type === "image" ? "image_count" : "chat_count";

  if (await useMysql()) {
    await mysqlPool.query(
      `UPDATE guest_sessions
       SET ${col} = ${col} + 1,
           first_interaction_at = COALESCE(first_interaction_at, ?),
           trial_expires_at = COALESCE(trial_expires_at, ?),
           last_activity_at = ?
       WHERE id = ?`,
      [now, expiresAt, now, sessionId]
    );
  } else {
    const s = memoryGuestSessions.get(sessionId);
    if (s) {
      if (type === "image") s.imageCount += 1;
      else s.chatCount += 1;
      if (!s.firstInteractionAt) s.firstInteractionAt = now;
      if (!s.trialExpiresAt) s.trialExpiresAt = expiresAt;
      s.lastActivityAt = now;
    }
  }

  const updated = await findById(sessionId);
  return getGuestStatusPayload(updated);
}

async function markGuestConverted(req, userId) {
  if (!req || !userId) return;
  const cookies = parseCookies(req.headers.cookie);
  const existingToken = cookies[GUEST_COOKIE_NAME];
  if (!existingToken) return;
  const tokenHash = hashToken(existingToken);
  if (await useMysql()) {
    await mysqlPool.query(
      `UPDATE guest_sessions SET converted_user_id = ?, last_activity_at = ? WHERE token_hash = ?`,
      [String(userId), Date.now(), tokenHash]
    );
  } else {
    for (const s of memoryGuestSessions.values()) {
      if (s.tokenHash === tokenHash) {
        s.convertedUserId = String(userId);
        s.lastActivityAt = Date.now();
      }
    }
  }
}

module.exports = {
  findOrCreateGuestSession,
  getGuestStatusPayload,
  checkGuestQuota,
  recordGuestSuccess,
  markGuestConverted,
};
