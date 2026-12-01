/**
 * Real-Time MySQL Aggregation & Analytics Store for ZyroChat Admin Dashboard
 * - All aggregations run in MySQL using parameterized queries
 * - Never exposes passwords, OTPs, session IDs, cookies, or private message text
 */

const mysqlPool = require("../db/mysqlPool");
const authStore = require("./authStore");
const db = require("../db");
const { parsePaginationParams, buildPaginationMeta, resolveSort } = require("../utils/pagination");

function toMysqlUtc(ts) {
  if (!ts) return null;
  const d = ts instanceof Date ? ts : new Date(Number(ts));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 23).replace("T", " ");
}

function fromMysqlUtc(val) {
  if (!val) return null;
  if (val instanceof Date) return val.getTime();
  const s = String(val);
  const iso = s.includes("T") ? s : s.replace(" ", "T") + "Z";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

async function safeQuery(sql, params = [], fallback = []) {
  if (!mysqlPool.isMysqlReady()) return fallback;
  try {
    return await mysqlPool.query(sql, params);
  } catch (err) {
    if (err?.code === "ER_NO_SUCH_TABLE" || String(err?.message || "").includes("doesn't exist")) {
      return fallback;
    }
    throw err;
  }
}

async function getOnlineWindowSeconds() {
  const rows = await safeQuery(
    `SELECT setting_value_json FROM admin_settings WHERE setting_key = 'online_window_seconds' LIMIT 1`,
    [],
    []
  );
  if (rows[0]) {
    try {
      const parsed = JSON.parse(rows[0].setting_value_json);
      if (Number(parsed?.seconds) > 0) return Number(parsed.seconds);
    } catch {}
  }
  return 300;
}

async function getOverviewAnalytics(days = 30) {
  const safeDays = Math.min(Math.max(Number(days) || 30, 1), 365);
  if (!mysqlPool.isMysqlReady()) {
    const users = await authStore.listUsersAdmin();
    return {
      kpis: {
        totalUsers: users.length,
        activeUsers: users.filter((u) => u.status === "active").length,
        newUsersToday: 0,
        newUsersWeek: 0,
        newUsersMonth: users.length,
        onlineUsers: 0,
        inactiveUsers: users.length,
        totalConversations: db.table("conversations").count(),
        totalMessages: db.table("messages").count(),
        totalAiRequests: db.table("usage_events").count(),
        totalImageGenerations: db.table("image_generations").count(),
        totalUploadedFiles: 0,
        totalProjects: db.table("projects").count(),
        totalFailedRequests: db.table("system_errors").count(),
        totalEmailVerifications: users.filter((u) => u.emailVerifiedAt).length,
      },
      charts: {
        registrationGrowth: [],
        dailyActiveUsers: [],
        aiRequestsOverTime: [],
        featureUsageComparison: [],
        newVsReturning: { newUsers: 0, returningUsers: 0 },
      },
    };
  }

  const now = Date.now();
  const startToday = new Date();
  startToday.setUTCHours(0, 0, 0, 0);
  const weekAgo = toMysqlUtc(now - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = toMysqlUtc(now - 30 * 24 * 60 * 60 * 1000);
  const rangeStart = toMysqlUtc(now - safeDays * 24 * 60 * 60 * 1000);
  const onlineSec = await getOnlineWindowSeconds();
  const onlineCutoff = toMysqlUtc(now - onlineSec * 1000);

  const [
    [userStats],
    [convCount],
    [msgCount],
    [imgCount],
    [fileCount],
    [projCount],
    [aiReqCount],
    [failedCount],
    [onlineCount],
    regSeries,
    dauSeries,
    mauSeries,
    aiSeries,
    chatSeries,
    imgSeries,
    modelSeries,
    featureSeries,
    [newVsRet],
  ] = await Promise.all([
    safeQuery(
      `SELECT
         COUNT(*) AS totalUsers,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeUsers,
         SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS newToday,
         SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS newWeek,
         SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS newMonth,
         SUM(CASE WHEN email_verified_at IS NOT NULL THEN 1 ELSE 0 END) AS verifiedUsers
       FROM users WHERE deleted_at IS NULL`,
      [toMysqlUtc(startToday.getTime()), weekAgo, monthAgo],
      [{}]
    ),
    safeQuery(`SELECT COUNT(*) AS cnt FROM conversations WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM messages WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM image_generations WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM uploaded_files WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM projects WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(
      `SELECT COUNT(*) AS cnt FROM user_activity_logs WHERE event_type IN ('ai_response_generated','image_generation_requested','research_used')`,
      [],
      [{ cnt: 0 }]
    ),
    safeQuery(`SELECT COUNT(*) AS cnt FROM user_activity_logs WHERE status = 'failed'`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM user_presence WHERE last_seen_at >= ?`, [onlineCutoff], [{ cnt: 0 }]),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count
       FROM users WHERE deleted_at IS NULL AND created_at >= ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(DISTINCT user_id) AS count
       FROM user_activity_logs WHERE user_id IS NOT NULL AND created_at >= ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(DISTINCT user_id) AS count
       FROM user_activity_logs WHERE user_id IS NOT NULL
       GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month ASC LIMIT 12`,
      [],
      []
    ),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count
       FROM user_activity_logs
       WHERE event_type IN ('ai_response_generated','image_generation_requested','research_used') AND created_at >= ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count
       FROM messages WHERE deleted_at IS NULL AND created_at >= ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count
       FROM image_generations WHERE deleted_at IS NULL AND created_at >= ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT COALESCE(model_info, 'default') AS model, COUNT(*) AS count
       FROM messages WHERE role = 'bot' AND deleted_at IS NULL AND created_at >= ?
       GROUP BY model_info ORDER BY count DESC LIMIT 10`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT feature_name AS feature, COUNT(*) AS totalCount, COUNT(DISTINCT user_id) AS uniqueUsers
       FROM user_activity_logs WHERE created_at >= ?
       GROUP BY feature_name ORDER BY totalCount DESC LIMIT 12`,
      [rangeStart],
      []
    ),
    safeQuery(
      `SELECT
         SUM(CASE WHEN u.created_at >= ? THEN 1 ELSE 0 END) AS newUsers,
         SUM(CASE WHEN u.created_at < ? THEN 1 ELSE 0 END) AS returningUsers
       FROM users u
       INNER JOIN (SELECT DISTINCT user_id FROM user_activity_logs WHERE created_at >= ?) a ON a.user_id = u.id
       WHERE u.deleted_at IS NULL`,
      [weekAgo, weekAgo, weekAgo],
      [{ newUsers: 0, returningUsers: 0 }]
    ),
  ]);

  const totalUsers = Number(userStats?.totalUsers || 0);
  const onlineUsers = Number(onlineCount?.cnt || 0);
  const usageEvents = db.table("usage_events").find() || [];
  const totalEstimatedCost = Number(
    usageEvents.reduce((acc, e) => acc + (Number(e.estimatedCost) || 0), 0).toFixed(4)
  );

  return {
    kpis: {
      totalUsers,
      activeUsers: Number(userStats?.activeUsers || 0),
      newUsersToday: Number(userStats?.newToday || 0),
      newUsersWeek: Number(userStats?.newWeek || 0),
      newUsersMonth: Number(userStats?.newMonth || 0),
      onlineUsers,
      inactiveUsers: Math.max(0, totalUsers - onlineUsers),
      totalConversations: Number(convCount?.cnt || 0),
      totalMessages: Number(msgCount?.cnt || 0),
      totalAiRequests: Number(aiReqCount?.cnt || 0),
      totalImageGenerations: Number(imgCount?.cnt || 0),
      totalUploadedFiles: Number(fileCount?.cnt || 0),
      totalProjects: Number(projCount?.cnt || 0),
      totalEstimatedCost,
      totalFailedRequests: Number(failedCount?.cnt || 0),
      totalEmailVerifications: Number(userStats?.verifiedUsers || 0),
    },
    charts: {
      registrationGrowth: regSeries.map((r) => ({ day: String(r.day).slice(0, 10), count: Number(r.count) })),
      dailyActiveUsers: dauSeries.map((r) => ({ day: String(r.day).slice(0, 10), count: Number(r.count) })),
      monthlyActiveUsers: mauSeries.map((r) => ({ month: String(r.month), count: Number(r.count) })),
      aiRequestsOverTime: aiSeries.map((r) => ({ day: String(r.day).slice(0, 10), count: Number(r.count) })),
      chatUsageSeries: chatSeries.map((r) => ({ day: String(r.day).slice(0, 10), count: Number(r.count) })),
      imageUsageSeries: imgSeries.map((r) => ({ day: String(r.day).slice(0, 10), count: Number(r.count) })),
      modelWiseUsage: modelSeries.map((r) => ({ model: String(r.model), count: Number(r.count) })),
      featureUsageComparison: featureSeries.map((r) => ({
        feature: r.feature,
        totalCount: Number(r.totalCount),
        uniqueUsers: Number(r.uniqueUsers),
      })),
      newVsReturning: {
        newUsers: Number(newVsRet?.newUsers || 0),
        returningUsers: Number(newVsRet?.returningUsers || 0),
      },
    },
  };
}

async function listUsersPaginated({
  search = "",
  status = "all",
  role = "all",
  verified = "all",
  dateFrom = "",
  dateTo = "",
  sort = "latest_reg",
  sortBy = "",
  sortOrder = "DESC",
  page = 1,
  limit = 10,
} = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });

  if (!mysqlPool.isMysqlReady()) {
    const all = await authStore.listUsersAdmin({ search, status });
    const slice = all.slice(offset, offset + safeLimit);
    return {
      data: slice,
      users: slice,
      total: all.length,
      page: safePage,
      limit: safeLimit,
      pagination: buildPaginationMeta(safePage, safeLimit, all.length),
    };
  }

  const onlineSec = await getOnlineWindowSeconds();
  const onlineCutoff = toMysqlUtc(Date.now() - onlineSec * 1000);

  const clauses = ["u.deleted_at IS NULL"];
  const params = [];

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    clauses.push("(u.name LIKE ? OR u.email LIKE ? OR CAST(u.id AS CHAR) = ?)");
    params.push(q, q, search.trim());
  }
  if (status && status !== "all") {
    clauses.push("u.status = ?");
    params.push(status);
  }
  if (verified === "verified") {
    clauses.push("u.email_verified_at IS NOT NULL");
  } else if (verified === "unverified") {
    clauses.push("u.email_verified_at IS NULL");
  }
  if (dateFrom) {
    clauses.push("u.created_at >= ?");
    params.push(`${dateFrom} 00:00:00`);
  }
  if (dateTo) {
    clauses.push("u.created_at <= ?");
    params.push(`${dateTo} 23:59:59`);
  }
  if (role && role !== "all") {
    clauses.push("EXISTS (SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id = ur2.role_id WHERE ur2.user_id = u.id AND r2.name = ?)");
    params.push(role);
  }

  const whereSql = clauses.join(" AND ");
  const [countRow] = await safeQuery(`SELECT COUNT(*) AS cnt FROM users u WHERE ${whereSql}`, params, [{ cnt: 0 }]);
  const allowedSorts = {
    created_at: "u.created_at",
    name: "u.name",
    email: "u.email",
    status: "u.status",
    last_activity: "COALESCE(up.last_seen_at, u.updated_at, u.created_at)",
  };
  const { col: sortCol, dir: sortDir } = sortBy
    ? resolveSort(sortBy, allowedSorts, "u.created_at", sortOrder)
    : {
        col: sort === "last_activity" ? "COALESCE(up.last_seen_at, u.updated_at, u.created_at)" : "u.created_at",
        dir: "DESC",
      };
  const orderSql = `${sortCol} ${sortDir}`;

  const rows = await safeQuery(
    `SELECT
       u.id, u.name, u.email, u.status, u.suspension_reason, u.suspended_at, u.email_verified_at, u.created_at, u.updated_at,
       (SELECT CASE WHEN tfa.enabled_at IS NOT NULL THEN 1 ELSE 0 END FROM user_two_factor_auth tfa WHERE tfa.user_id = u.id LIMIT 1) AS twoFactorEnabled,
       (SELECT MAX(lh.created_at) FROM login_history lh WHERE lh.user_id = u.id AND lh.status = 'success') AS last_login_at,
       COALESCE((SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id ORDER BY r.id DESC LIMIT 1), 'user') AS role,
       up.last_seen_at,
       (SELECT COUNT(*) FROM conversations c WHERE c.user_id = u.id AND c.deleted_at IS NULL) AS totalConversations,
       (SELECT COUNT(*) FROM messages m WHERE m.user_id = u.id AND m.deleted_at IS NULL) AS totalMessages,
       (SELECT COUNT(*) FROM image_generations ig WHERE ig.user_id = u.id AND ig.deleted_at IS NULL) AS totalImages,
       (SELECT COUNT(*) FROM uploaded_files uf WHERE uf.user_id = u.id AND uf.deleted_at IS NULL) AS totalFiles,
       (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id AND p.deleted_at IS NULL) AS totalProjects,
       (SELECT COUNT(*) FROM user_activity_logs ual WHERE ual.user_id = u.id AND ual.event_type IN ('ai_response_generated','image_generation_requested','research_used')) AS totalAiRequests
     FROM users u
     LEFT JOIN user_presence up ON up.user_id = u.id
     WHERE ${whereSql}
     ORDER BY ${orderSql}
     LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset],
    []
  );

  const onlineCutoffMs = fromMysqlUtc(onlineCutoff) || 0;
  const totalRecords = Number(countRow?.cnt || 0);
  const mappedUsers = rows.map((u) => {
    const lastSeenMs = fromMysqlUtc(u.last_seen_at);
    return {
      id: String(u.id),
      name: u.name,
      email: u.email,
      role: u.role || "user",
      status: u.status,
      suspensionReason: u.suspension_reason || null,
      suspendedAt: fromMysqlUtc(u.suspended_at),
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
      emailVerifiedAt: fromMysqlUtc(u.email_verified_at),
      lastLoginAt: fromMysqlUtc(u.last_login_at),
      lastSeenAt: lastSeenMs,
      isOnline: Boolean(lastSeenMs && lastSeenMs >= onlineCutoffMs),
      createdAt: fromMysqlUtc(u.created_at),
      totalConversations: Number(u.totalConversations || 0),
      totalMessages: Number(u.totalMessages || 0),
      totalAiRequests: Number(u.totalAiRequests || 0),
      totalImages: Number(u.totalImages || 0),
      totalFiles: Number(u.totalFiles || 0),
      totalProjects: Number(u.totalProjects || 0),
      source: "email_password",
    };
  });
  return {
    data: mappedUsers,
    users: mappedUsers,
    total: totalRecords,
    page: safePage,
    limit: safeLimit,
    pagination: buildPaginationMeta(safePage, safeLimit, totalRecords),
  };
}

async function getUserDetailAndActivity(userId, { eventType = "all", dateFrom = "", dateTo = "", page = 1, limit = 10 } = {}) {
  const user = await authStore.findUserById(userId);
  if (!user) return null;

  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });

  if (!mysqlPool.isMysqlReady()) {
    return {
      user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status, emailVerifiedAt: user.emailVerifiedAt, createdAt: user.createdAt },
      analytics: { totalConversations: 0, totalMessages: 0, totalAiRequests: 0, totalImages: 0, imageSuccess: 0, imageFailed: 0, totalFiles: 0, totalProjects: 0, featureBreakdown: [], modelBreakdown: [] },
      timeline: { events: [], total: 0, page: safePage, limit: safeLimit },
    };
  }

  const uid = Number(userId);
  const [
    [counts],
    [imgStats],
    [presence],
    featureRows,
    modelRows,
  ] = await Promise.all([
    safeQuery(
      `SELECT
         (SELECT COUNT(*) FROM conversations WHERE user_id = ? AND deleted_at IS NULL) AS totalConversations,
         (SELECT COUNT(*) FROM messages WHERE user_id = ? AND deleted_at IS NULL) AS totalMessages,
         (SELECT COUNT(*) FROM uploaded_files WHERE user_id = ? AND deleted_at IS NULL) AS totalFiles,
         (SELECT COUNT(*) FROM projects WHERE user_id = ? AND deleted_at IS NULL) AS totalProjects,
         (SELECT COUNT(*) FROM user_activity_logs WHERE user_id = ? AND event_type IN ('ai_response_generated','image_generation_requested','research_used')) AS totalAiRequests`,
      [uid, uid, uid, uid, uid],
      [{}]
    ),
    safeQuery(
      `SELECT
         COUNT(*) AS totalImages,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS imageSuccess,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS imageFailed
       FROM image_generations WHERE user_id = ? AND deleted_at IS NULL`,
      [uid],
      [{}]
    ),
    safeQuery(`SELECT last_seen_at, last_feature FROM user_presence WHERE user_id = ? LIMIT 1`, [uid], []),
    safeQuery(
      `SELECT feature_name AS feature, COUNT(*) AS count
       FROM user_activity_logs WHERE user_id = ?
       GROUP BY feature_name ORDER BY count DESC`,
      [uid],
      []
    ),
    safeQuery(
      `SELECT COALESCE(model_info, 'default') AS model, COUNT(*) AS count
       FROM messages WHERE user_id = ? AND role = 'bot' AND deleted_at IS NULL
       GROUP BY model_info ORDER BY count DESC LIMIT 10`,
      [uid],
      []
    ),
  ]);

  const clauses = ["user_id = ?"];
  const params = [uid];
  if (eventType && eventType !== "all") {
    clauses.push("event_type = ?");
    params.push(eventType);
  }
  if (dateFrom) {
    clauses.push("created_at >= ?");
    params.push(`${dateFrom} 00:00:00`);
  }
  if (dateTo) {
    clauses.push("created_at <= ?");
    params.push(`${dateTo} 23:59:59`);
  }
  const whereSql = clauses.join(" AND ");
  const [tlCount] = await safeQuery(`SELECT COUNT(*) AS cnt FROM user_activity_logs WHERE ${whereSql}`, params, [{ cnt: 0 }]);
  const tlRows = await safeQuery(
    `SELECT id, user_id, event_type, feature_name, resource_type, resource_id, status, error_category, request_id, metadata_json, created_at
     FROM user_activity_logs WHERE ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset],
    []
  );

  const daysActive = Math.max(1, Math.ceil((Date.now() - (user.createdAt || Date.now())) / (24 * 60 * 60 * 1000)));
  const totalAiRequests = Number(counts?.totalAiRequests || 0);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      createdAt: user.createdAt,
      lastSeenAt: fromMysqlUtc(presence[0]?.last_seen_at),
      lastFeature: presence[0]?.last_feature || null,
    },
    analytics: {
      totalConversations: Number(counts?.totalConversations || 0),
      totalMessages: Number(counts?.totalMessages || 0),
      totalAiRequests,
      avgRequestsPerDay: Number((totalAiRequests / daysActive).toFixed(2)),
      totalImages: Number(imgStats?.totalImages || 0),
      imageSuccess: Number(imgStats?.imageSuccess || 0),
      imageFailed: Number(imgStats?.imageFailed || 0),
      totalFiles: Number(counts?.totalFiles || 0),
      totalProjects: Number(counts?.totalProjects || 0),
      featureBreakdown: featureRows.map((r) => ({ feature: r.feature, count: Number(r.count) })),
      modelBreakdown: modelRows.map((r) => ({ model: r.model, count: Number(r.count) })),
    },
    timeline: {
      data: tlRows.map((e) => ({
        id: String(e.id),
        userId: String(e.user_id),
        eventType: e.event_type,
        featureName: e.feature_name,
        resourceType: e.resource_type,
        resourceId: e.resource_id,
        status: e.status,
        errorCategory: e.error_category,
        requestId: e.request_id,
        createdAt: fromMysqlUtc(e.created_at),
      })),
      events: tlRows.map((e) => ({
        id: String(e.id),
        userId: String(e.user_id),
        eventType: e.event_type,
        featureName: e.feature_name,
        resourceType: e.resource_type,
        resourceId: e.resource_id,
        status: e.status,
        errorCategory: e.error_category,
        requestId: e.request_id,
        createdAt: fromMysqlUtc(e.created_at),
      })),
      total: Number(tlCount?.cnt || 0),
      page: safePage,
      limit: safeLimit,
      pagination: buildPaginationMeta(safePage, safeLimit, Number(tlCount?.cnt || 0)),
    },
  };
}

async function listLiveActivity({ eventType = "all", featureName = "all", status = "all", page = 1, limit = 10 } = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (!mysqlPool.isMysqlReady()) {
    return { data: [], events: [], total: 0, page: safePage, limit: safeLimit, pagination: buildPaginationMeta(safePage, safeLimit, 0) };
  }

  const clauses = ["1=1"];
  const params = [];
  if (eventType && eventType !== "all") {
    clauses.push("a.event_type = ?");
    params.push(eventType);
  }
  if (featureName && featureName !== "all") {
    clauses.push("a.feature_name = ?");
    params.push(featureName);
  }
  if (status && status !== "all") {
    clauses.push("a.status = ?");
    params.push(status);
  }
  const whereSql = clauses.join(" AND ");
  const [cntRow] = await safeQuery(`SELECT COUNT(*) AS cnt FROM user_activity_logs a WHERE ${whereSql}`, params, [{ cnt: 0 }]);
  const rows = await safeQuery(
    `SELECT a.id, a.user_id, COALESCE(u.name, u.email, 'System') AS userLabel, a.event_type, a.feature_name, a.resource_type, a.resource_id, a.status, a.error_category, a.request_id, a.created_at
     FROM user_activity_logs a
     LEFT JOIN users u ON u.id = a.user_id
     WHERE ${whereSql}
     ORDER BY a.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset],
    []
  );

  const mappedEvents = rows.map((r) => ({
    id: String(r.id),
    userId: r.user_id ? String(r.user_id) : null,
    userLabel: r.userLabel,
    eventType: r.event_type,
    featureName: r.feature_name,
    resourceType: r.resource_type,
    resourceId: r.resource_id,
    status: r.status,
    errorCategory: r.error_category,
    requestId: r.request_id,
    createdAt: fromMysqlUtc(r.created_at),
  }));
  const totalEvents = Number(cntRow?.cnt || 0);
  return {
    data: mappedEvents,
    events: mappedEvents,
    total: totalEvents,
    page: safePage,
    limit: safeLimit,
    pagination: buildPaginationMeta(safePage, safeLimit, totalEvents),
  };
}

async function getFeatureAnalytics(days = 30, { page = 1, limit = 10 } = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (!mysqlPool.isMysqlReady()) {
    return { data: [], features: [], mostPopular: null, leastUsed: null, pagination: buildPaginationMeta(safePage, safeLimit, 0) };
  }
  const rangeStart = toMysqlUtc(Date.now() - Math.max(Number(days) || 30, 1) * 24 * 60 * 60 * 1000);
  const rows = await safeQuery(
    `SELECT
       feature_name AS feature,
       COUNT(*) AS totalUsage,
       COUNT(DISTINCT user_id) AS uniqueUsers,
       SUM(CASE WHEN created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 DAY) THEN 1 ELSE 0 END) AS dailyUsage,
       SUM(CASE WHEN created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS monthlyUsage,
       SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failedCount
     FROM user_activity_logs
     WHERE created_at >= ?
     GROUP BY feature_name
     ORDER BY totalUsage DESC`,
    [rangeStart],
    []
  );

  const allFeatures = rows.map((r) => ({
    feature: r.feature,
    totalUsage: Number(r.totalUsage || 0),
    uniqueUsers: Number(r.uniqueUsers || 0),
    dailyUsage: Number(r.dailyUsage || 0),
    monthlyUsage: Number(r.monthlyUsage || 0),
    failedCount: Number(r.failedCount || 0),
  }));
  const pagedFeatures = allFeatures.slice(offset, offset + safeLimit);

  return {
    data: pagedFeatures,
    features: pagedFeatures,
    mostPopular: allFeatures[0] || null,
    leastUsed: allFeatures.length > 0 ? allFeatures[allFeatures.length - 1] : null,
    pagination: buildPaginationMeta(safePage, safeLimit, allFeatures.length),
  };
}

async function getAiUsageSummary() {
  if (!mysqlPool.isMysqlReady()) return { models: [], imageStats: { total: 0, completed: 0, failed: 0 }, dailyUsage: [], monthlyUsage: [], tokenNote: "Token & cost metrics are shown only when reported by providers." };
  const [models, [imageStats], dailyUsage, monthlyUsage] = await Promise.all([
    safeQuery(
      `SELECT COALESCE(model_info, 'default') AS model, COUNT(*) AS requests
       FROM messages WHERE role = 'bot' AND deleted_at IS NULL
       GROUP BY model_info ORDER BY requests DESC LIMIT 15`,
      [],
      []
    ),
    safeQuery(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
       FROM image_generations WHERE deleted_at IS NULL`,
      [],
      [{}]
    ),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(*) AS requests
       FROM user_activity_logs
       WHERE event_type IN ('ai_response_generated','image_generation_requested','research_used')
       GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 30`,
      [],
      []
    ),
    safeQuery(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS requests
       FROM user_activity_logs
       WHERE event_type IN ('ai_response_generated','image_generation_requested','research_used')
       GROUP BY DATE_FORMAT(created_at, '%Y-%m') ORDER BY month DESC LIMIT 12`,
      [],
      []
    ),
  ]);

  const usageEvents = db.table("usage_events").find() || [];
  const totalInputTokens = usageEvents.reduce((acc, e) => acc + Number(e.inputTokens || 0), 0);
  const totalOutputTokens = usageEvents.reduce((acc, e) => acc + Number(e.outputTokens || 0), 0);
  const estimatedCostUsd = usageEvents.reduce((acc, e) => acc + Number(e.estimatedCost || 0), 0);

  return {
    models: models.map((m) => ({ model: m.model, requests: Number(m.requests || 0) })),
    imageStats: {
      total: Number(imageStats?.total || 0),
      completed: Number(imageStats?.completed || 0),
      failed: Number(imageStats?.failed || 0),
    },
    dailyUsage: dailyUsage.map((r) => ({ day: String(r.day).slice(0, 10), requests: Number(r.requests || 0) })).reverse(),
    monthlyUsage: monthlyUsage.map((r) => ({ month: String(r.month), requests: Number(r.requests || 0) })).reverse(),
    tokenMetrics: {
      available: usageEvents.length > 0,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      estimatedCostUsd: Number(estimatedCostUsd.toFixed(4)),
      note: "Estimated from provider-reported usage events where available.",
    },
  };
}

async function getImageGenerationsAdmin({ status = "all", page = 1, limit = 10 } = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (!mysqlPool.isMysqlReady()) {
    return {
      summary: { total: 0, completed: 0, failed: 0, pending: 0 },
      byUser: [],
      byModel: [],
      data: [],
      generations: [],
      total: 0,
      page: safePage,
      limit: safeLimit,
      pagination: buildPaginationMeta(safePage, safeLimit, 0),
    };
  }

  const clauses = ["ig.deleted_at IS NULL"];
  const params = [];
  if (status && status !== "all") {
    clauses.push("ig.status = ?");
    params.push(status);
  }
  const whereSql = clauses.join(" AND ");

  const [[summary], [cntRow], byUser, byModel, rows] = await Promise.all([
    safeQuery(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
         SUM(CASE WHEN status IN ('pending','processing') THEN 1 ELSE 0 END) AS pending
       FROM image_generations WHERE deleted_at IS NULL`,
      [],
      [{}]
    ),
    safeQuery(`SELECT COUNT(*) AS cnt FROM image_generations ig WHERE ${whereSql}`, params, [{ cnt: 0 }]),
    safeQuery(
      `SELECT ig.user_id AS userId, COALESCE(u.name, u.email, 'Unknown') AS userLabel, u.email, COUNT(*) AS count
       FROM image_generations ig
       LEFT JOIN users u ON u.id = ig.user_id
       WHERE ig.deleted_at IS NULL
       GROUP BY ig.user_id, u.name, u.email
       ORDER BY count DESC LIMIT 15`,
      [],
      []
    ),
    safeQuery(
      `SELECT COALESCE(model, 'default') AS model, COUNT(*) AS count
       FROM image_generations WHERE deleted_at IS NULL
       GROUP BY model ORDER BY count DESC LIMIT 10`,
      [],
      []
    ),
    safeQuery(
      `SELECT ig.id, ig.user_id, COALESCE(u.email, 'Unowned') AS ownerEmail, ig.model, ig.status, ig.created_at
       FROM image_generations ig
       LEFT JOIN users u ON u.id = ig.user_id
       WHERE ${whereSql}
       ORDER BY ig.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, safeLimit, offset],
      []
    ),
  ]);

  const mappedGenerations = rows.map((r) => ({
    id: String(r.id),
    userId: r.user_id ? String(r.user_id) : null,
    ownerEmail: r.ownerEmail,
    model: r.model || "default",
    status: r.status || "completed",
    createdAt: fromMysqlUtc(r.created_at),
  }));
  const totalImages = Number(cntRow?.cnt || 0);
  return {
    summary: {
      total: Number(summary?.total || 0),
      completed: Number(summary?.completed || 0),
      failed: Number(summary?.failed || 0),
      pending: Number(summary?.pending || 0),
    },
    byUser: byUser.map((r) => ({
      userId: r.userId ? String(r.userId) : null,
      userLabel: r.userLabel,
      email: r.email || null,
      count: Number(r.count || 0),
    })),
    byModel: byModel.map((r) => ({ model: r.model, count: Number(r.count || 0) })),
    data: mappedGenerations,
    generations: mappedGenerations,
    total: totalImages,
    page: safePage,
    limit: safeLimit,
    pagination: buildPaginationMeta(safePage, safeLimit, totalImages),
  };
}

async function getConversationsMeta({ page = 1, limit = 10 } = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (!mysqlPool.isMysqlReady()) {
    return {
      data: [],
      conversations: [],
      total: 0,
      page: safePage,
      limit: safeLimit,
      pagination: buildPaginationMeta(safePage, safeLimit, 0),
    };
  }

  const [[cntRow], [deletedRow], [msgTotalRow], perUser, dailyGrowth, rows] = await Promise.all([
    safeQuery(`SELECT COUNT(*) AS cnt FROM conversations WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM conversations WHERE deleted_at IS NOT NULL`, [], [{ cnt: 0 }]),
    safeQuery(`SELECT COUNT(*) AS cnt FROM messages WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(
      `SELECT c.user_id AS userId, COALESCE(u.email, 'Unowned') AS ownerEmail, COUNT(*) AS count
       FROM conversations c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.deleted_at IS NULL
       GROUP BY c.user_id, u.email ORDER BY count DESC LIMIT 10`,
      [],
      []
    ),
    safeQuery(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count
       FROM conversations WHERE deleted_at IS NULL
       GROUP BY DATE(created_at) ORDER BY day DESC LIMIT 14`,
      [],
      []
    ),
    safeQuery(
      `SELECT c.id, c.user_id, u.email AS ownerEmail, c.title, c.is_archived, c.created_at, c.updated_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL) AS messageCount
       FROM conversations c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.deleted_at IS NULL
       ORDER BY c.updated_at DESC
       LIMIT ? OFFSET ?`,
      [safeLimit, offset],
      []
    ),
  ]);

  const mappedConversations = rows.map((r) => ({
    id: r.id,
    userId: r.user_id ? String(r.user_id) : null,
    ownerEmail: r.ownerEmail || "Unowned",
    title: r.title,
    isArchived: Boolean(r.is_archived),
    messageCount: Number(r.messageCount || 0),
    createdAt: fromMysqlUtc(r.created_at),
    updatedAt: fromMysqlUtc(r.updated_at),
  }));
  const totalConvs = Number(cntRow?.cnt || 0);
  return {
    deletedCount: Number(deletedRow?.cnt || 0),
    totalMessages: Number(msgTotalRow?.cnt || 0),
    perUser: perUser.map((r) => ({ userId: r.userId ? String(r.userId) : null, ownerEmail: r.ownerEmail, count: Number(r.count || 0) })),
    dailyGrowth: dailyGrowth.map((r) => ({ day: String(r.day).slice(0, 10), count: Number(r.count || 0) })).reverse(),
    data: mappedConversations,
    conversations: mappedConversations,
    total: totalConvs,
    page: safePage,
    limit: safeLimit,
    pagination: buildPaginationMeta(safePage, safeLimit, totalConvs),
  };
}

async function getStorageStats({ page = 1, limit = 10 } = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });
  if (!mysqlPool.isMysqlReady()) {
    return {
      files: { count: 0, totalBytes: 0 },
      images: { count: 0 },
      failedUploads: 0,
      byMime: [],
      byUser: [],
      recentFiles: [],
      pagination: buildPaginationMeta(safePage, safeLimit, 0),
    };
  }
  const [[fileAgg], [imgAgg], [failedAgg], byMime, byUser, recentFiles] = await Promise.all([
    safeQuery(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(file_size), 0) AS totalBytes FROM uploaded_files WHERE deleted_at IS NULL`,
      [],
      [{ cnt: 0, totalBytes: 0 }]
    ),
    safeQuery(`SELECT COUNT(*) AS cnt FROM image_generations WHERE deleted_at IS NULL`, [], [{ cnt: 0 }]),
    safeQuery(
      `SELECT COUNT(*) AS cnt FROM user_activity_logs WHERE feature_name = 'files' AND status = 'failed'`,
      [],
      [{ cnt: 0 }]
    ),
    safeQuery(
      `SELECT COALESCE(mime_type, 'unknown') AS mimeType, COUNT(*) AS count, COALESCE(SUM(file_size), 0) AS bytes
       FROM uploaded_files WHERE deleted_at IS NULL GROUP BY mime_type ORDER BY count DESC LIMIT 10`,
      [],
      []
    ),
    safeQuery(
      `SELECT uf.user_id AS userId, COALESCE(u.email, 'Unknown') AS ownerEmail, COUNT(*) AS fileCount, COALESCE(SUM(uf.file_size), 0) AS totalBytes
       FROM uploaded_files uf
       LEFT JOIN users u ON u.id = uf.user_id
       WHERE uf.deleted_at IS NULL
       GROUP BY uf.user_id, u.email ORDER BY totalBytes DESC LIMIT 15`,
      [],
      []
    ),
    safeQuery(
      `SELECT uf.id, uf.user_id, COALESCE(u.email, 'Unknown') AS ownerEmail, uf.original_filename, uf.mime_type, uf.file_size, uf.created_at
       FROM uploaded_files uf
       LEFT JOIN users u ON u.id = uf.user_id
       WHERE uf.deleted_at IS NULL ORDER BY uf.created_at DESC LIMIT ? OFFSET ?`,
      [safeLimit, offset],
      []
    ),
  ]);

  const mappedFiles = recentFiles.map((r) => ({
    id: String(r.id),
    userId: r.user_id ? String(r.user_id) : null,
    ownerEmail: r.ownerEmail,
    fileName: r.original_filename || "file",
    mimeType: r.mime_type || "unknown",
    fileSize: Number(r.file_size || 0),
    createdAt: fromMysqlUtc(r.created_at),
  }));
  const totalFilesCount = Number(fileAgg?.cnt || 0);

  return {
    files: { count: totalFilesCount, totalBytes: Number(fileAgg?.totalBytes || 0) },
    images: { count: Number(imgAgg?.cnt || 0) },
    failedUploads: Number(failedAgg?.cnt || 0),
    byMime: byMime.map((r) => ({ mimeType: r.mimeType, count: Number(r.count || 0), bytes: Number(r.bytes || 0) })),
    byUser: byUser.map((r) => ({
      userId: r.userId ? String(r.userId) : null,
      ownerEmail: r.ownerEmail,
      fileCount: Number(r.fileCount || 0),
      totalBytes: Number(r.totalBytes || 0),
    })),
    data: mappedFiles,
    recentFiles: mappedFiles,
    pagination: buildPaginationMeta(safePage, safeLimit, totalFilesCount),
  };
}

async function getRolesAndPermissions() {
  if (!mysqlPool.isMysqlReady()) return { roles: [] };
  const rows = await safeQuery(
    `SELECT r.id AS roleId, r.name AS roleName, r.description, p.permission_key
     FROM roles r
     LEFT JOIN role_permissions rp ON rp.role_id = r.id
     LEFT JOIN permissions p ON p.id = rp.permission_id
     ORDER BY r.id ASC`,
    [],
    []
  );
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.roleName)) {
      map.set(row.roleName, { id: String(row.roleId), name: row.roleName, description: row.description, permissions: [] });
    }
    if (row.permission_key) {
      map.get(row.roleName).permissions.push(row.permission_key);
    }
  }
  return { roles: [...map.values()] };
}

async function listAllPermissions() {
  if (!mysqlPool.isMysqlReady()) return [];
  const rows = await safeQuery(
    `SELECT id, permission_key AS permissionKey, description FROM permissions ORDER BY id ASC`,
    [],
    []
  );
  return rows.map((r) => ({
    id: String(r.id),
    key: r.permissionKey,
    description: r.description || "",
  }));
}

async function listAdminsSummary({ search = "", status = "all", role = "all", page = 1, limit = 10 } = {}) {
  const { page: safePage, limit: safeLimit, offset } = parsePaginationParams({ page, limit }, { defaultLimit: 10 });

  if (!mysqlPool.isMysqlReady()) {
    return {
      summary: {
        totalAdmins: 0,
        activeAdmins: 0,
        inactiveAdmins: 0,
        suspendedAdmins: 0,
        recentlyLoggedInAdmins: 0,
      },
      data: [],
      admins: [],
      total: 0,
      page: safePage,
      limit: safeLimit,
      pagination: buildPaginationMeta(safePage, safeLimit, 0),
    };
  }

  const onlineSec = await getOnlineWindowSeconds();
  const onlineCutoff = toMysqlUtc(Date.now() - onlineSec * 1000);
  const onlineCutoffMs = fromMysqlUtc(onlineCutoff) || 0;
  const recentLoginCutoff = toMysqlUtc(Date.now() - 24 * 60 * 60 * 1000);

  const adminRoleCondition = `EXISTS (
    SELECT 1 FROM user_roles ur0
    JOIN roles r0 ON r0.id = ur0.role_id
    WHERE ur0.user_id = u.id AND r0.name IN ('super_admin', 'admin')
  )`;

  const [summaryRow] = await safeQuery(
    `SELECT
       COUNT(*) AS totalAdmins,
       SUM(CASE WHEN u.status = 'active' THEN 1 ELSE 0 END) AS activeAdmins,
       SUM(CASE WHEN u.status IN ('disabled', 'pending_verification') THEN 1 ELSE 0 END) AS inactiveAdmins,
       SUM(CASE WHEN u.status = 'suspended' THEN 1 ELSE 0 END) AS suspendedAdmins,
       SUM(CASE WHEN EXISTS (
         SELECT 1 FROM login_history lh2
         WHERE lh2.user_id = u.id AND lh2.status = 'success' AND lh2.created_at >= ?
       ) THEN 1 ELSE 0 END) AS recentlyLoggedInAdmins
     FROM users u
     WHERE u.deleted_at IS NULL AND ${adminRoleCondition}`,
    [recentLoginCutoff],
    [{}]
  );

  const clauses = ["u.deleted_at IS NULL", adminRoleCondition];
  const params = [];

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    clauses.push("(u.name LIKE ? OR u.email LIKE ? OR CAST(u.id AS CHAR) = ?)");
    params.push(q, q, search.trim());
  }
  if (status && status !== "all") {
    clauses.push("u.status = ?");
    params.push(status);
  }
  if (role === "super_admin" || role === "admin") {
    clauses.push(
      "EXISTS (SELECT 1 FROM user_roles urf JOIN roles rf ON rf.id = urf.role_id WHERE urf.user_id = u.id AND rf.name = ?)"
    );
    params.push(role);
  }

  const whereSql = clauses.join(" AND ");
  const [cntRow] = await safeQuery(`SELECT COUNT(*) AS cnt FROM users u WHERE ${whereSql}`, params, [{ cnt: 0 }]);

  const rows = await safeQuery(
    `SELECT
       u.id, u.name, u.email, u.status, u.email_verified_at, u.created_at, u.updated_at,
       CASE
         WHEN EXISTS (SELECT 1 FROM user_roles ur1 JOIN roles r1 ON r1.id = ur1.role_id WHERE ur1.user_id = u.id AND r1.name = 'super_admin') THEN 'super_admin'
         ELSE 'admin'
       END AS role,
       (SELECT MAX(lh.created_at) FROM login_history lh WHERE lh.user_id = u.id AND lh.status = 'success') AS last_login_at,
       up.last_seen_at,
       (SELECT COUNT(*) FROM user_sessions us WHERE us.user_id = u.id AND us.revoked_at IS NULL AND us.expires_at > UTC_TIMESTAMP(3)) AS activeSessions
     FROM users u
     LEFT JOIN user_presence up ON up.user_id = u.id
     WHERE ${whereSql}
     ORDER BY FIELD(role, 'super_admin', 'admin'), u.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset],
    []
  );

  const admins = await Promise.all(
    rows.map(async (u) => {
      const rbac = await authStore.getUserRolesAndPermissions(String(u.id));
      const lastSeenMs = fromMysqlUtc(u.last_seen_at);
      return {
        id: String(u.id),
        name: u.name,
        email: u.email,
        role: rbac.role,
        roles: rbac.roles,
        permissions: rbac.permissions,
        status: u.status,
        emailVerifiedAt: fromMysqlUtc(u.email_verified_at),
        lastLoginAt: fromMysqlUtc(u.last_login_at),
        lastSeenAt: lastSeenMs,
        isOnline: Boolean(lastSeenMs && lastSeenMs >= onlineCutoffMs),
        activeSessions: Number(u.activeSessions || 0),
        createdAt: fromMysqlUtc(u.created_at),
      };
    })
  );

  const totalAdminsCount = Number(cntRow?.cnt || 0);
  return {
    summary: {
      totalAdmins: Number(summaryRow?.totalAdmins || 0),
      activeAdmins: Number(summaryRow?.activeAdmins || 0),
      inactiveAdmins: Number(summaryRow?.inactiveAdmins || 0),
      suspendedAdmins: Number(summaryRow?.suspendedAdmins || 0),
      recentlyLoggedInAdmins: Number(summaryRow?.recentlyLoggedInAdmins || 0),
    },
    data: admins,
    admins,
    total: totalAdminsCount,
    page: safePage,
    limit: safeLimit,
    pagination: buildPaginationMeta(safePage, safeLimit, totalAdminsCount),
  };
}

async function getAdminSettings() {
  const rows = await safeQuery(`SELECT setting_key, setting_value_json, updated_at FROM admin_settings`, [], []);
  const settings = {};
  for (const r of rows) {
    try {
      settings[r.setting_key] = JSON.parse(r.setting_value_json);
    } catch {
      settings[r.setting_key] = r.setting_value_json;
    }
  }
  return settings;
}

async function saveAdminSettings(adminUserId, updates = {}) {
  if (!mysqlPool.isMysqlReady()) return updates;
  const uid = Number(adminUserId) || null;
  for (const [k, v] of Object.entries(updates)) {
    await mysqlPool.query(
      `INSERT INTO admin_settings (setting_key, setting_value_json, updated_by)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE setting_value_json = VALUES(setting_value_json), updated_by = VALUES(updated_by)`,
      [String(k).slice(0, 64), JSON.stringify(v), uid]
    );
  }
  return getAdminSettings();
}

module.exports = {
  getOverviewAnalytics,
  listUsersPaginated,
  getUserDetailAndActivity,
  listLiveActivity,
  getFeatureAnalytics,
  getAiUsageSummary,
  getImageGenerationsAdmin,
  getConversationsMeta,
  getStorageStats,
  getRolesAndPermissions,
  listAllPermissions,
  listAdminsSummary,
  getAdminSettings,
  saveAdminSettings,
};
