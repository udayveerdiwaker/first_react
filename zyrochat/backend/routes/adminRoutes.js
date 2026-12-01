/**
 * Administrator Dashboard, User Management & System Health API Routes
 */

const express = require("express");
const router = express.Router();
const db = require("../db");
const authStore = require("../services/authStore");
const {
  requireAdmin,
  requireSuperAdmin,
  requirePermission,
  hasSuperAdminRole,
  csrfProtect,
} = require("../middleware/auth");
const { logAudit } = require("../services/auditService");
const systemHealthService = require("../services/systemHealthService");
const adminAnalyticsStore = require("../services/adminAnalyticsStore");
const activityService = require("../services/activityService");
const emailService = require("../services/emailService");
const {
  hashPassword,
  validatePasswordStrength,
  generateSecureToken,
  generateNumericOtp,
  hashToken,
} = require("../utils/cryptoSecurity");

// Apply requireAdmin and CSRF protection to all endpoints in this router
router.use(requireAdmin);
router.use(csrfProtect);

/**
 * GET /api/admin/metrics
 * Computes live operational metrics directly from the database
 */
router.get("/metrics", async (_req, res, next) => {
  try {
    const users = await authStore.listUsersAdmin();
    const activeUsers = users.filter((u) => u.status === "active").length;
    const pendingVerificationUsers = users.filter((u) => u.status === "pending_verification").length;
    const suspendedUsers = users.filter((u) => u.status === "suspended" || u.status === "disabled").length;
    const messages = db.table("messages").count();
    const usageEvents = db.table("usage_events").find();
    const aiRequests = usageEvents.length;
    const filesProcessed = db.table("knowledge_documents").count();
    const researchSessions = db.table("research_sessions").count();
    const toolCalls = usageEvents.filter((u) => u.type === "tool" || u.type === "search").length;
    const errors = db.table("system_errors").count();

    const estimatedCost = Number(
      usageEvents.reduce((sum, u) => sum + (Number(u.estimatedCost) || 0), 0).toFixed(4)
    );

    res.json({
      metrics: {
        totalUsers: users.length,
        activeUsers,
        pendingVerificationUsers,
        suspendedUsers,
        totalMessages: messages,
        aiRequests,
        filesProcessed,
        researchSessions,
        toolCalls,
        totalErrors: errors,
        estimatedCost,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/overview
 * Real MySQL KPIs & time-series charts for the Admin Overview
 */
router.get("/overview", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const days = Number(req.query.days || 30);
    const data = await adminAnalyticsStore.getOverviewAnalytics(days);
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/users
 * Paginated, searchable, filterable user directory with activity & resource counts
 */
router.get("/users", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const result = await adminAnalyticsStore.listUsersPaginated({
      search: String(req.query.q || req.query.search || "").trim(),
      status: String(req.query.status || "all").trim(),
      role: String(req.query.role || "all").trim(),
      verified: String(req.query.verified || "all").trim(),
      dateFrom: String(req.query.dateFrom || "").trim(),
      dateTo: String(req.query.dateTo || "").trim(),
      sort: String(req.query.sort || "latest_reg").trim(),
      sortBy: String(req.query.sortBy || "").trim(),
      sortOrder: String(req.query.sortOrder || "DESC").trim(),
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/users/:id
 * Detailed user profile, AI usage breakdown & chronological activity timeline
 */
router.get("/users/:id", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const detail = await adminAnalyticsStore.getUserDetailAndActivity(req.params.id, {
      eventType: String(req.query.eventType || "all"),
      dateFrom: String(req.query.dateFrom || ""),
      dateTo: String(req.query.dateTo || ""),
      page: req.query.page,
      limit: req.query.limit,
    });
    if (!detail) {
      return res.status(404).json({ success: false, error: "User not found" });
    }
    res.json({ success: true, ...detail });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/users/:id/activity
 */
router.get("/users/:id/activity", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const detail = await adminAnalyticsStore.getUserDetailAndActivity(req.params.id, {
      eventType: String(req.query.eventType || "all"),
      dateFrom: String(req.query.dateFrom || ""),
      dateTo: String(req.query.dateTo || ""),
      page: req.query.page,
      limit: req.query.limit,
    });
    if (!detail) {
      return res.status(404).json({ success: false, error: "User not found" });
    }
    res.json({ success: true, ...detail.timeline });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/users/:id/verify
 * Admin action to mark an account verified & active
 */
router.post("/users/:id/verify", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const updated = await authStore.markEmailVerified(req.params.id);
    if (!updated) return res.status(404).json({ error: "User not found" });
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.params.id,
      action: "admin_verified_user",
      resourceType: "user",
      resourceId: req.params.id,
      ipAddress: req.ip,
    });
    res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/live-activity & SSE stream
 */
router.get("/live-activity", async (req, res, next) => {
  try {
    const data = await adminAnalyticsStore.listLiveActivity({
      eventType: String(req.query.eventType || "all"),
      featureName: String(req.query.featureName || "all"),
      status: String(req.query.status || "all"),
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get("/live-activity/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: "connected", timestamp: Date.now() })}\n\n`);
  activityService.subscribeLiveActivity(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 25_000);
  req.on("close", () => clearInterval(heartbeat));
});

router.get("/ai-usage", requirePermission("analytics.read"), async (_req, res, next) => {
  try {
    const data = await adminAnalyticsStore.getAiUsageSummary();
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get("/image-generations", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const data = await adminAnalyticsStore.getImageGenerationsAdmin({
      status: String(req.query.status || "all"),
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get("/feature-analytics", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const data = await adminAnalyticsStore.getFeatureAnalytics(req.query.days, {
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get("/conversations-meta", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const data = await adminAnalyticsStore.getConversationsMeta({
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get("/storage-stats", requirePermission("analytics.read"), async (req, res, next) => {
  try {
    const data = await adminAnalyticsStore.getStorageStats({
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.get("/roles", async (_req, res, next) => {
  try {
    const [data, allPermissions] = await Promise.all([
      adminAnalyticsStore.getRolesAndPermissions(),
      adminAnalyticsStore.listAllPermissions(),
    ]);
    res.json({ success: true, ...data, allPermissions });
  } catch (err) {
    next(err);
  }
});

router.get("/settings", requirePermission("settings.manage"), async (_req, res, next) => {
  try {
    const settings = await adminAnalyticsStore.getAdminSettings();
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
});

router.put("/settings", requirePermission("settings.manage"), async (req, res, next) => {
  try {
    const settings = await adminAnalyticsStore.saveAdminSettings(req.user.id, req.body || {});
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "admin_settings_updated",
      resourceType: "admin_settings",
      resourceId: "global",
      ipAddress: req.ip,
    });
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
});

async function isLastActiveAdmin(targetUserId) {
  const allUsers = await authStore.listUsersAdmin();
  const activeAdmins = allUsers.filter(
    (u) =>
      u.status === "active" &&
      (u.role === "admin" ||
        u.role === "super_admin" ||
        (Array.isArray(u.roles) && (u.roles.includes("admin") || u.roles.includes("super_admin"))))
  );
  return activeAdmins.length <= 1 && activeAdmins.some((u) => String(u.id) === String(targetUserId));
}

async function guardTargetNotHigherThanActor(req, targetUserId) {
  const target = await authStore.findUserById(targetUserId);
  if (!target) return { errorStatus: 404, error: "User not found" };
  if (hasSuperAdminRole(target) && !hasSuperAdminRole(req.user)) {
    return { errorStatus: 403, error: "Only a Super Admin can modify a Super Admin account" };
  }
  return { target };
}

/**
 * POST /api/admin/users/:id/suspend
 * Suspends a user account
 */
router.post("/users/:id/suspend", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (String(id) === String(req.user.id)) {
      return res.status(400).json({ error: "Cannot suspend your own administrator account" });
    }
    const guard = await guardTargetNotHigherThanActor(req, id);
    if (guard.error) return res.status(guard.errorStatus).json({ error: guard.error });

    if (await authStore.isLastActiveSuperAdmin(id)) {
      return res.status(400).json({ error: "Cannot suspend the last active Super Admin account" });
    }
    if (await isLastActiveAdmin(id)) {
      return res.status(400).json({ error: "Cannot suspend the last active administrator account" });
    }

    if (guard.target.status === "suspended") {
      return res.json({
        success: true,
        user: guard.target,
        alreadySuspended: true,
        emailDelivered: false,
        message: "Account is already suspended. No duplicate email sent.",
      });
    }

    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    const suspendedAt = Date.now();
    const updated = await authStore.updateUserStatus(id, "suspended", {
      reason,
      actorUserId: req.user.id,
    });
    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    await authStore.revokeAllUserSessions(id, null);
    const emailRes = await emailService
      .sendAccountSuspendedEmail(guard.target, { reason, suspendedAt })
      .catch((e) => ({ delivered: false, mode: "smtp_failed", errorMessage: e.message }));

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "account_suspended",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
      metadata: { reason: reason || null, emailDelivered: Boolean(emailRes.delivered) },
    });
    logAudit("account_suspended", "user", id, { status: "suspended", reason: reason || null }, req);
    res.json({
      success: true,
      user: updated,
      emailDelivered: Boolean(emailRes.delivered),
      emailMode: emailRes.mode,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/users/:id/activate
 * Activates a user account
 */
router.post("/users/:id/activate", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const { id } = req.params;
    const guard = await guardTargetNotHigherThanActor(req, id);
    if (guard.error) return res.status(guard.errorStatus).json({ error: guard.error });

    const updated = await authStore.updateUserStatus(id, "active");
    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "account_activated",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    logAudit("account_activated", "user", id, { status: "active" }, req);
    res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/users/:id/restore
 * Restores a user account to active
 */
router.post("/users/:id/restore", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const { id } = req.params;
    const guard = await guardTargetNotHigherThanActor(req, id);
    if (guard.error) return res.status(guard.errorStatus).json({ error: guard.error });

    const wasSuspended = guard.target.status === "suspended";
    const updated = await authStore.updateUserStatus(id, "active");
    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    let emailDelivered = false;
    if (wasSuspended) {
      const emailRes = await emailService.sendAccountRestoredEmail(guard.target).catch(() => ({ delivered: false }));
      emailDelivered = Boolean(emailRes.delivered);
    }

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "account_restored",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
      metadata: { wasSuspended, emailDelivered },
    });
    logAudit("account_restored", "user", id, { status: "active" }, req);
    res.json({ success: true, user: updated, emailDelivered });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/admin/users/:id/role
 * Updates a user's RBAC role ('user', 'admin', or 'super_admin') - Super Admin only
 */
router.put("/users/:id/role", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body || {};
    if (role !== "user" && role !== "admin" && role !== "super_admin") {
      return res.status(400).json({ error: "Role must be 'user', 'admin', or 'super_admin'" });
    }
    if (String(id) === String(req.user.id) && role !== "super_admin") {
      return res.status(400).json({ error: "Cannot demote your own Super Admin account" });
    }
    if (role !== "super_admin" && (await authStore.isLastActiveSuperAdmin(id))) {
      return res.status(400).json({ error: "Cannot demote the last active Super Admin account" });
    }
    if (role === "user" && (await isLastActiveAdmin(id))) {
      return res.status(400).json({ error: "Cannot demote the last active administrator account" });
    }

    const updated = await authStore.setUserRole(id, role);
    if (!updated) {
      return res.status(404).json({ error: "User not found" });
    }

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "user_role_updated",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
      metadata: { role },
    });
    res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/users/:id/revoke-sessions
 * Revokes all active sessions for a specific user
 */
router.post("/users/:id/revoke-sessions", requirePermission("users.manage"), async (req, res, next) => {
  try {
    const { id } = req.params;
    const guard = await guardTargetNotHigherThanActor(req, id);
    if (guard.error) return res.status(guard.errorStatus).json({ error: guard.error });

    await authStore.revokeAllUserSessions(id, null);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_revoked_user_sessions",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true, message: "All active sessions revoked for user." });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * SUPER ADMIN MULTI-ADMIN MANAGEMENT ROUTES
 * ==========================================================================*/

function sanitizeAdminUser(u) {
  if (!u) return null;
  return {
    id: String(u.id),
    name: u.name,
    email: u.email,
    role: u.role,
    roles: u.roles,
    permissions: u.permissions || [],
    status: u.status,
    emailVerifiedAt: u.emailVerifiedAt || null,
    createdAt: u.createdAt || null,
  };
}

router.get("/admins", requireSuperAdmin, async (req, res, next) => {
  try {
    const [data, allPermissions] = await Promise.all([
      adminAnalyticsStore.listAdminsSummary({
        search: String(req.query.q || req.query.search || "").trim(),
        status: String(req.query.status || "all").trim(),
        role: String(req.query.role || "all").trim(),
        page: req.query.page,
        limit: req.query.limit,
      }),
      adminAnalyticsStore.listAllPermissions(),
    ]);
    res.json({ success: true, ...data, allPermissions });
  } catch (err) {
    next(err);
  }
});

router.post("/admins", requireSuperAdmin, async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
      role = "admin",
      permissions = [],
      status = "active",
      sendVerificationEmail = false,
    } = req.body || {};

    if (!name || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 150) {
      return res.status(400).json({ error: "Full name must be between 2 and 150 characters." });
    }
    const normEmail = authStore.normalizeEmail(email);
    if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
      return res.status(400).json({ error: "Valid email address is required." });
    }
    if (!password || typeof password !== "string") {
      return res.status(400).json({ error: "Password is required." });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: "Password and confirmation password do not match." });
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      return res.status(400).json({ error: strengthErr });
    }
    if (role !== "admin" && role !== "super_admin") {
      return res.status(400).json({ error: "Admin role must be 'admin' or 'super_admin'." });
    }
    const allowedStatuses = new Set(["active", "disabled", "pending_verification"]);
    const targetStatus = allowedStatuses.has(status) ? status : "active";

    const existing = await authStore.findUserByEmail(normEmail);
    if (existing) {
      return res.status(409).json({ error: "An account with this email address already exists." });
    }

    const passwordHash = hashPassword(password);
    const created = await authStore.createAdminAccount({
      name: name.trim(),
      email: normEmail,
      passwordHash,
      roleName: role,
      permissionKeys: Array.isArray(permissions) ? permissions : null,
      status: sendVerificationEmail ? "pending_verification" : targetStatus,
      actorUserId: req.user.id,
    });

    if (sendVerificationEmail && created) {
      const now = Date.now();
      const rawToken = generateSecureToken(32);
      const otpCode = generateNumericOtp(6);
      await authStore.createVerificationToken(
        created.id,
        hashToken(rawToken),
        now + 10 * 60 * 1000,
        hashToken(otpCode),
        5
      );
      await emailService.sendVerificationEmail(created, rawToken, otpCode).catch(() => {});
    }

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: created.id,
      action: "admin_account_created",
      resourceType: "user",
      resourceId: created.id,
      ipAddress: req.ip,
      metadata: { role, status: created.status },
    });
    logAudit("admin_account_created", "user", created.id, { role }, req);

    res.status(201).json({ success: true, admin: sanitizeAdminUser(created) });
  } catch (err) {
    next(err);
  }
});

router.put("/admins/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, email } = req.body || {};
    const target = await authStore.findUserById(id);
    if (!target) return res.status(404).json({ error: "Admin account not found." });

    if (email) {
      const normEmail = authStore.normalizeEmail(email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
        return res.status(400).json({ error: "Valid email address is required." });
      }
      const dup = await authStore.findUserByEmail(normEmail);
      if (dup && String(dup.id) !== String(id)) {
        return res.status(409).json({ error: "Another account already uses this email address." });
      }
    }
    if (name !== undefined && (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 150)) {
      return res.status(400).json({ error: "Name must be between 2 and 150 characters." });
    }

    const updated = await authStore.updateAdminProfile(id, { name, email });
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_profile_updated",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true, admin: sanitizeAdminUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.put("/admins/:id/permissions", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { permissions } = req.body || {};
    if (!Array.isArray(permissions)) {
      return res.status(400).json({ error: "Permissions must be an array of permission keys." });
    }
    const target = await authStore.findUserById(id);
    if (!target) return res.status(404).json({ error: "Admin account not found." });
    if (target.role === "super_admin") {
      return res.status(400).json({ error: "Super Admin retains all system permissions." });
    }

    const updated = await authStore.setUserPermissions(id, permissions, req.user.id);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_permissions_updated",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
      metadata: { permissions },
    });
    res.json({ success: true, admin: sanitizeAdminUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.put("/admins/:id/role", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body || {};
    if (role !== "admin" && role !== "super_admin" && role !== "user") {
      return res.status(400).json({ error: "Role must be 'super_admin', 'admin', or 'user'." });
    }
    if (String(id) === String(req.user.id) && role !== "super_admin") {
      return res.status(400).json({ error: "Cannot demote your own Super Admin account." });
    }
    if (role !== "super_admin" && (await authStore.isLastActiveSuperAdmin(id))) {
      return res.status(400).json({ error: "Cannot demote the last active Super Admin account." });
    }

    const updated = await authStore.setUserRole(id, role);
    if (!updated) return res.status(404).json({ error: "Admin account not found." });

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_role_updated",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
      metadata: { role },
    });
    res.json({ success: true, admin: sanitizeAdminUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.post("/admins/:id/status", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    if (!["active", "disabled", "suspended"].includes(status)) {
      return res.status(400).json({ error: "Status must be 'active', 'disabled', or 'suspended'." });
    }
    if (String(id) === String(req.user.id) && status !== "active") {
      return res.status(400).json({ error: "Cannot deactivate or suspend your own Super Admin account." });
    }
    if (status !== "active" && (await authStore.isLastActiveSuperAdmin(id))) {
      return res.status(400).json({ error: "Cannot suspend or deactivate the last active Super Admin." });
    }

    const updated = await authStore.updateUserStatus(id, status);
    if (!updated) return res.status(404).json({ error: "Admin account not found." });
    if (status !== "active") {
      await authStore.revokeAllUserSessions(id, null);
    }

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: `admin_status_${status}`,
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true, admin: sanitizeAdminUser(updated) });
  } catch (err) {
    next(err);
  }
});

router.post("/admins/:id/reset-password", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { password, confirmPassword } = req.body || {};
    if (!password || typeof password !== "string") {
      return res.status(400).json({ error: "New password is required." });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: "Password and confirmation do not match." });
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) return res.status(400).json({ error: strengthErr });

    const target = await authStore.findUserById(id);
    if (!target) return res.status(404).json({ error: "Admin account not found." });

    await authStore.updateUserPassword(id, hashPassword(password));
    await authStore.revokeAllUserSessions(id, null);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_password_reset_by_super_admin",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true, message: "Password updated and active sessions revoked." });
  } catch (err) {
    next(err);
  }
});

router.post("/admins/:id/revoke-sessions", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const target = await authStore.findUserById(id);
    if (!target) return res.status(404).json({ error: "Admin account not found." });

    await authStore.revokeAllUserSessions(id, null);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_sessions_revoked",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true, message: "All active sessions revoked for admin." });
  } catch (err) {
    next(err);
  }
});

router.delete("/admins/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (String(id) === String(req.user.id)) {
      return res.status(400).json({ error: "Cannot delete your own Super Admin account." });
    }
    if (await authStore.isLastActiveSuperAdmin(id)) {
      return res.status(400).json({ error: "Cannot delete the last active Super Admin account." });
    }
    const target = await authStore.findUserById(id);
    if (!target) return res.status(404).json({ error: "Admin account not found." });

    await authStore.softDeleteAdmin(id);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: id,
      action: "admin_account_deleted",
      resourceType: "user",
      resourceId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true, message: "Admin account archived safely." });
  } catch (err) {
    next(err);
  }
});

/* ============================================================================
 * SUPER ADMIN INVITATION ROUTES
 * ==========================================================================*/

router.get("/invitations", requireSuperAdmin, async (req, res, next) => {
  try {
    const result = await authStore.listAdminInvitationsPaginated({
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.post("/invitations", requireSuperAdmin, async (req, res, next) => {
  try {
    const { name, email, role = "admin", permissions = [], expiresHours = 48 } = req.body || {};
    if (!name || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 150) {
      return res.status(400).json({ error: "Full name must be between 2 and 150 characters." });
    }
    const normEmail = authStore.normalizeEmail(email);
    if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
      return res.status(400).json({ error: "Valid email address is required." });
    }
    if (role !== "admin" && role !== "super_admin") {
      return res.status(400).json({ error: "Role must be 'admin' or 'super_admin'." });
    }
    const existing = await authStore.findUserByEmail(normEmail);
    if (existing) {
      return res.status(409).json({ error: "An account with this email address already exists." });
    }

    const safeHours = Math.min(Math.max(Number(expiresHours) || 48, 1), 168);
    const rawToken = generateSecureToken(32);
    const expiresAt = Date.now() + safeHours * 60 * 60 * 1000;

    const invitation = await authStore.createAdminInvitation({
      email: normEmail,
      name: name.trim(),
      roleName: role,
      permissions: role === "super_admin" ? [] : Array.isArray(permissions) ? permissions : [],
      tokenHash: hashToken(rawToken),
      invitedBy: req.user.id,
      expiresAt,
    });

    const emailResult = await emailService.sendAdminInvitationEmail({
      name: invitation.name,
      email: invitation.email,
      roleName: invitation.roleName,
      rawToken,
      invitedByName: req.user.name || req.user.email,
      expiresHours: safeHours,
    });

    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      action: "admin_invitation_sent",
      resourceType: "admin_invitation",
      resourceId: invitation.id,
      ipAddress: req.ip,
      metadata: { role, emailDelivered: Boolean(emailResult.delivered) },
    });

    res.status(201).json({
      success: true,
      invitation,
      emailDelivered: Boolean(emailResult.delivered),
      emailMode: emailResult.mode,
      ...(process.env.NODE_ENV === "test" && process.env.EXPOSE_TEST_TOKENS === "true"
        ? { testInviteToken: rawToken }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/invitations/:id/revoke", requireSuperAdmin, async (req, res, next) => {
  try {
    const revoked = await authStore.revokeAdminInvitation(req.params.id);
    if (!revoked) {
      return res.status(404).json({ error: "Pending invitation not found." });
    }
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      action: "admin_invitation_revoked",
      resourceType: "admin_invitation",
      resourceId: req.params.id,
      ipAddress: req.ip,
    });
    res.json({ success: true, message: "Invitation revoked." });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/login-history
 */
router.get("/login-history", requirePermission("security.logs.read"), async (req, res, next) => {
  try {
    const result = await authStore.listLoginHistoryPaginated({
      page: req.query.page,
      limit: req.query.limit,
      search: String(req.query.search || req.query.q || "").trim(),
      status: String(req.query.status || "all").trim(),
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/security-logs
 */
router.get("/security-logs", requirePermission("security.logs.read"), async (req, res, next) => {
  try {
    const result = await authStore.listSecurityAuditLogsPaginated({
      page: req.query.page,
      limit: req.query.limit,
      search: String(req.query.search || req.query.q || "").trim(),
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/audit-logs
 * Retrieves paginated MySQL security audit trail in reverse chronological order
 */
router.get("/audit-logs", requirePermission("security.logs.read"), async (req, res, next) => {
  try {
    const result = await authStore.listSecurityAuditLogsPaginated({
      page: req.query.page,
      limit: req.query.limit,
      search: String(req.query.search || req.query.q || "").trim(),
    });
    const auditLogs = (result.securityLogs || []).map((l) => ({
      id: `sec-${l.id}`,
      actorUserId: l.actorUserId,
      targetUserId: l.targetUserId,
      action: l.action,
      resourceType: l.resourceType,
      targetType: l.resourceType,
      resourceId: l.resourceId,
      targetId: l.resourceId,
      ipAddress: l.ipAddress,
      ip: l.ipAddress,
      metadata: l.metadata || null,
      timestamp: l.createdAt,
    }));
    res.json({ success: true, data: auditLogs, auditLogs, pagination: result.pagination });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/system-health
 * Evaluates real-time health across all system dependencies
 */
router.get("/system-health", requirePermission("system.health.read"), async (_req, res, next) => {
  try {
    const report = await systemHealthService.getSystemHealthReport();
    res.json(report);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/errors
 * Returns recent system error logs
 */
router.get("/errors", requirePermission("system.health.read"), (_req, res) => {
  const errors = db.table("system_errors").find();
  errors.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  res.json({ errors: errors.slice(0, 50) });
});

module.exports = router;
