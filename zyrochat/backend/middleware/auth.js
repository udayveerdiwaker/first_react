/**
 * Server-Side Authentication, Session Cookie, CSRF & RBAC Middleware
 */

const db = require("../db");
const mysqlPool = require("../db/mysqlPool");
const authStore = require("../services/authStore");
const guestSessionStore = require("../services/guestSessionStore");
const { hashToken } = require("../utils/cryptoSecurity");
const { touchPresence } = require("../services/activityService");

const SESSION_COOKIE_NAME = "zyro_session";
const CSRF_COOKIE_NAME = "zyro_csrf";
const ADMIN_SESSION_COOKIE_NAME = "zyro_admin_session";
const ADMIN_CSRF_COOKIE_NAME = "zyro_admin_csrf";
const SESSION_IDLE_TIMEOUT_MS = Number(process.env.SESSION_IDLE_TIMEOUT_MS || 2 * 60 * 60 * 1000); // 2h

function getRequestAuthScope(req) {
  const headerScope = String(req.headers["x-auth-scope"] || "").toLowerCase();
  if (headerScope === "admin") return "admin";
  if (headerScope === "web") return "web";
  const url = req.originalUrl || req.url || "";
  if (url.startsWith("/api/admin")) return "admin";
  return "web";
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return cookies;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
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

/**
 * Middleware: Attaches req.user and req.sessionId from HttpOnly session cookie (or test headers when non-strict)
 */
async function userContextMiddleware(req, res, next) {
  try {
    if (!mysqlPool.isMysqlReady() && mysqlPool.isMysqlConfigured()) {
      await mysqlPool.ensureMysqlConnection();
    }
    const cookies = parseCookies(req.headers.cookie);
    const scope = getRequestAuthScope(req);
    req.authScope = scope;

    let rawSessionToken = null;
    if (scope === "admin") {
      // Strictly prefer admin session cookie; only fall back to web cookie if no explicit x-auth-scope header and no admin cookie
      rawSessionToken = cookies[ADMIN_SESSION_COOKIE_NAME] || (!req.headers["x-auth-scope"] ? cookies[SESSION_COOKIE_NAME] : null);
      req.usedAdminCookie = Boolean(cookies[ADMIN_SESSION_COOKIE_NAME]);
    } else {
      rawSessionToken = cookies[SESSION_COOKIE_NAME];
      req.usedAdminCookie = false;
    }

    if (rawSessionToken) {
      const tokenHash = hashToken(rawSessionToken);
      const session = await authStore.findActiveSessionByHash(tokenHash);
      if (session) {
        const now = Date.now();
        // Check idle timeout
        if (session.lastActivityAt && now - session.lastActivityAt > SESSION_IDLE_TIMEOUT_MS) {
          await authStore.revokeSessionById(session.id, session.userId);
        } else {
          const user = await authStore.findUserById(session.userId);
          if (user && user.status !== "suspended" && user.status !== "disabled") {
            req.user = user;
            req.sessionId = session.id;
            req.authMethod = "cookie";
            // Touch session activity and user presence asynchronously (throttled)
            void touchPresence(user.id);
            if (!session.lastActivityAt || now - session.lastActivityAt > 60_000) {
              authStore.touchSession(session.id).catch(() => {});
            }
            return next();
          }
        }
      }
    }

    // Support explicit header-based identity ONLY in automated test runner when strict flags are off
    const isTestRunner =
      process.env.NODE_ENV === "test" &&
      process.env.AUTH_STRICT !== "true" &&
      process.env.DB_STRICT !== "true";
    if (isTestRunner) {
      const customUserId = req.headers["x-user-id"];
      const customEmail = req.headers["x-user-email"];

      if (customUserId) {
        const user = db.table("users").findById(customUserId);
        if (user && user.status !== "suspended" && user.status !== "disabled") {
          req.user = { ...user, role: user.role || "member" };
          req.authMethod = "header";
          return next();
        }
        req.user = { id: customUserId, name: customUserId, role: "member", status: "active" };
        req.authMethod = "header";
        return next();
      }

      if (customEmail) {
        const user = db.table("users").findOne({ email: customEmail });
        if (user && user.status !== "suspended" && user.status !== "disabled") {
          req.user = { ...user, role: user.role || "member" };
          req.authMethod = "header";
          return next();
        }
      }

      // Default admin fallback ONLY for non-auth legacy routes when AUTH_STRICT !== "true"
      if (!req.path.startsWith("/api/auth")) {
        const admin = db.table("users").findOne({ role: "admin" });
        req.user = admin || { id: "usr-admin", name: "Admin", role: "admin", status: "active" };
        req.authMethod = "fallback";
        return next();
      }
    }

    req.user = null;
    req.sessionId = null;
    req.authMethod = "anonymous";
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware: Requires an explicit authenticated session (no anonymous fallback)
 */
function requireSessionAuth(req, res, next) {
  if (!req.user || req.authMethod === "anonymous" || req.authMethod === "fallback") {
    return res.status(401).json({
      success: false,
      error: "Authentication required",
      code: "UNAUTHORIZED",
    });
  }
  if (req.user.status === "suspended" || req.user.status === "disabled") {
    return res.status(403).json({
      success: false,
      error: "Account is suspended or disabled",
      code: "ACCOUNT_DISABLED",
    });
  }
  next();
}

/**
 * Middleware: CSRF protection for cookie-authenticated state-changing requests
 */
function csrfProtect(req, res, next) {
  if (req.authMethod !== "cookie") return next();
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();

  const cookies = parseCookies(req.headers.cookie);
  const csrfCookie = req.usedAdminCookie
    ? cookies[ADMIN_CSRF_COOKIE_NAME]
    : cookies[CSRF_COOKIE_NAME] || (req.authScope === "admin" ? cookies[ADMIN_CSRF_COOKIE_NAME] : undefined);
  const csrfHeader = req.headers["x-csrf-token"];

  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return res.status(403).json({
      success: false,
      error: "Invalid or missing CSRF token",
      code: "CSRF_INVALID",
    });
  }
  next();
}

/**
 * Middleware: Requires active authentication (compatible with existing routes)
 */
function requireAuth(req, res, next) {
  if (!req.user || req.authMethod === "anonymous") {
    return res.status(401).json({
      success: false,
      error: "Authentication required",
      code: "UNAUTHORIZED",
    });
  }
  if (req.user.status === "suspended" || req.user.status === "disabled") {
    return res.status(403).json({
      success: false,
      error: "Account is suspended or disabled",
      code: "ACCOUNT_DISABLED",
    });
  }
  next();
}

/**
 * Middleware: Allows authenticated users OR attaches a verified server-side guest session
 */
async function requireAuthOrGuest(req, res, next) {
  try {
    if (req.user && req.authMethod !== "anonymous") {
      if (req.user.status === "suspended" || req.user.status === "disabled") {
        return res.status(403).json({
          success: false,
          error: "Account is suspended or disabled",
          code: "ACCOUNT_DISABLED",
        });
      }
      req.isGuest = false;
      return next();
    }

    const guestSession = await guestSessionStore.findOrCreateGuestSession(req, res);
    req.isGuest = true;
    req.guestSession = guestSession;
    req.guestId = guestSession.id;
    return next();
  } catch (err) {
    next(err);
  }
}

function hasAdminRole(user) {
  if (!user) return false;
  if (user.role === "admin" || user.role === "super_admin") return true;
  return Array.isArray(user.roles) && (user.roles.includes("admin") || user.roles.includes("super_admin"));
}

function hasSuperAdminRole(user) {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  return Array.isArray(user.roles) && user.roles.includes("super_admin");
}

/**
 * Middleware: Requires administrator or super_admin role (401 if unauthenticated, 403 if not admin)
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.authMethod === "anonymous" || req.authMethod === "fallback") {
    return res.status(401).json({
      success: false,
      error: "Authentication required",
      code: "UNAUTHORIZED",
    });
  }
  if (!hasAdminRole(req.user)) {
    return res.status(403).json({
      success: false,
      error: "Administrator permissions required",
      code: "FORBIDDEN",
    });
  }
  next();
}

/**
 * Middleware: Requires super_admin role (401 if unauthenticated, 403 if not super_admin)
 */
function requireSuperAdmin(req, res, next) {
  if (!req.user || req.authMethod === "anonymous" || req.authMethod === "fallback") {
    return res.status(401).json({
      success: false,
      error: "Authentication required",
      code: "UNAUTHORIZED",
    });
  }
  if (!hasSuperAdminRole(req.user)) {
    return res.status(403).json({
      success: false,
      error: "Super Administrator permissions required",
      code: "SUPER_ADMIN_REQUIRED",
    });
  }
  next();
}

/**
 * Middleware: Requires a specific RBAC permission key (super_admin bypasses; admin must hold permission)
 */
function requirePermission(permissionKey) {
  return (req, res, next) => {
    if (!req.user || req.authMethod === "anonymous" || req.authMethod === "fallback") {
      return res.status(401).json({ success: false, error: "Authentication required" });
    }
    if (hasSuperAdminRole(req.user)) return next();
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (!perms.includes(permissionKey)) {
      return res.status(403).json({
        success: false,
        code: "MISSING_PERMISSION",
        error: `Missing permission: ${permissionKey}`,
      });
    }
    next();
  };
}

/**
 * Middleware: Enforces workspace membership role hierarchy
 * Allowed roles: ['owner', 'admin', 'member', 'viewer']
 */
function requireWorkspaceRole(allowedRoles = ["owner", "admin", "member"]) {
  return (req, res, next) => {
    const workspaceId =
      req.params.workspaceId ||
      req.params.id ||
      req.body?.workspaceId ||
      req.query?.workspaceId ||
      "ws-default";

    if (hasAdminRole(req.user)) {
      return next();
    }

    const membership = db.table("workspace_members").findOne({
      workspaceId,
      userId: req.user?.id,
    });

    if (!membership || !allowedRoles.includes(membership.role)) {
      return res.status(403).json({
        error: `Insufficient permissions for workspace: required one of [${allowedRoles.join(", ")}]`,
      });
    }

    req.workspaceRole = membership.role;
    next();
  };
}

module.exports = {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_CSRF_COOKIE_NAME,
  getRequestAuthScope,
  parseCookies,
  userContextMiddleware,
  requireSessionAuth,
  csrfProtect,
  requireAuth,
  requireAuthOrGuest,
  requireAdmin,
  requireSuperAdmin,
  requirePermission,
  requireWorkspaceRole,
  hasAdminRole,
  hasSuperAdminRole,
};
