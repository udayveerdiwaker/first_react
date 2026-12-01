/**
 * ZyroChat Authentication, Session, Verification, Password Recovery & 2FA Routes
 */

const express = require("express");
const router = express.Router();
const QRCode = require("qrcode");
const authStore = require("../services/authStore");
const guestSessionStore = require("../services/guestSessionStore");
const emailService = require("../services/emailService");
const activityService = require("../services/activityService");
const { createRateLimiter } = require("../middleware/rateLimiter");
const {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_CSRF_COOKIE_NAME,
  getRequestAuthScope,
  requireSessionAuth,
  csrfProtect,
} = require("../middleware/auth");
const {
  validatePasswordStrength,
  hashPassword,
  verifyPassword,
  generateSecureToken,
  generateNumericOtp,
  hashToken,
  encryptSecret,
  decryptSecret,
  generateTotpSecret,
  verifyTotpCode,
  buildOtpAuthUri,
  generateRecoveryCodes,
} = require("../utils/cryptoSecurity");

// Strict rate limiters for sensitive auth endpoints
const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_LOGIN_MAX_ATTEMPTS || 20),
  message: "Too many login attempts. Please try again later.",
});

const recoveryLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many verification or recovery requests. Please wait a few minutes.",
});

// Track resend cooldowns in memory (60 seconds per email)
const resendCooldownMap = new Map();

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}

function parseDeviceName(ua = "") {
  if (!ua) return "Unknown Device";
  if (/mobile|android|iphone|ipad/i.test(ua)) return "Mobile Browser";
  if (/edg/i.test(ua)) return "Microsoft Edge";
  if (/chrome/i.test(ua)) return "Google Chrome";
  if (/firefox/i.test(ua)) return "Mozilla Firefox";
  if (/safari/i.test(ua)) return "Apple Safari";
  return "Desktop Browser";
}

function getCookieOptions(req, maxAgeMs, httpOnly = true) {
  const isProd = process.env.NODE_ENV === "production";
  const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
  const crossOrigin = Boolean(process.env.FRONTEND_URL && process.env.APP_URL && process.env.FRONTEND_URL !== process.env.APP_URL);
  return {
    httpOnly,
    secure: isProd || isHttps,
    sameSite: crossOrigin && (isProd || isHttps) ? "none" : "lax",
    path: "/",
    ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
  };
}

function setAuthCookies(req, res, rawSessionToken, maxAgeMs, scope = "web") {
  const csrfToken = generateSecureToken(24);
  const sessCookie = scope === "admin" ? ADMIN_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
  const csrfCookie = scope === "admin" ? ADMIN_CSRF_COOKIE_NAME : CSRF_COOKIE_NAME;
  res.cookie(sessCookie, rawSessionToken, getCookieOptions(req, maxAgeMs, true));
  res.cookie(csrfCookie, csrfToken, getCookieOptions(req, maxAgeMs, false));
  return csrfToken;
}

function clearAuthCookies(req, res, scope = "web") {
  const baseOpts = getCookieOptions(req, undefined, true);
  const sessCookie = scope === "admin" ? ADMIN_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
  const csrfCookie = scope === "admin" ? ADMIN_CSRF_COOKIE_NAME : CSRF_COOKIE_NAME;
  res.clearCookie(sessCookie, baseOpts);
  res.clearCookie(csrfCookie, { ...baseOpts, httpOnly: false });
}

function sanitizeUser(user, twoFactorEnabled = false, twoFactorLastEnabledAt = null) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || "user",
    roles: user.roles || [user.role || "user"],
    permissions: user.permissions || [],
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt || null,
    twoFactorEnabled: Boolean(twoFactorEnabled),
    twoFactorLastEnabledAt: twoFactorLastEnabledAt || null,
    termsAcceptedVersion: user.termsAcceptedVersion || null,
    termsAcceptedAt: user.termsAcceptedAt || null,
    createdAt: user.createdAt,
  };
}

async function issueUserSession(req, res, user, rememberMe = false, scope = "web") {
  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = Date.now() + ttlMs;
  const ua = req.headers["user-agent"] || "";
  const ipAddress = getClientIp(req);

  const session = await authStore.createSession({
    userId: user.id,
    sessionTokenHash: tokenHash,
    ipAddress,
    userAgent: ua,
    deviceName: parseDeviceName(ua),
    expiresAt,
  });

  setAuthCookies(req, res, rawToken, ttlMs, scope);
  void guestSessionStore.markGuestConverted(req, user.id).catch(() => {});
  return session;
}

/**
 * POST /api/auth/register
 */
router.post("/register", recoveryLimiter, async (req, res, next) => {
  try {
    const { name, email, password, confirmPassword, acceptTerms, termsVersion } = req.body || {};

    if (!name || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 150) {
      return res.status(400).json({ success: false, error: "Full name must be between 2 and 150 characters." });
    }

    const normEmail = authStore.normalizeEmail(email);
    if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail) || normEmail.length > 255) {
      return res.status(400).json({ success: false, error: "Please enter a valid email address." });
    }

    if (!acceptTerms) {
      return res.status(400).json({ success: false, error: "You must accept the Terms and Conditions." });
    }

    const pwError = validatePasswordStrength(password);
    if (pwError) {
      return res.status(400).json({ success: false, error: pwError });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ success: false, error: "Passwords do not match." });
    }

    const existing = await authStore.findUserByEmail(normEmail);
    if (existing) {
      return res.status(409).json({ success: false, error: "An account with this email already exists." });
    }

    const passwordHash = hashPassword(password);
    const autoActivate = process.env.REQUIRE_EMAIL_VERIFICATION === "false";
    const user = await authStore.createUser({
      name: name.trim(),
      email: normEmail,
      passwordHash,
      status: autoActivate ? "active" : "pending_verification",
      roleName: "user",
      termsVersion: termsVersion || "2026-12-01",
    });

    const rawToken = generateSecureToken(32);
    const otpCode = generateNumericOtp(6);
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
    await authStore.createVerificationToken(
      user.id,
      hashToken(rawToken),
      expiresAt,
      hashToken(otpCode),
      5
    );
    const emailResult = autoActivate
      ? { delivered: false, mode: "skipped_auto_activate" }
      : await emailService.sendVerificationEmail(user, rawToken, otpCode);

    await authStore.recordSecurityAudit({
      actorUserId: user.id,
      targetUserId: user.id,
      action: "user_registered",
      resourceType: "user",
      resourceId: user.id,
      ipAddress: getClientIp(req),
      details: { emailDelivered: emailResult.delivered, emailMode: emailResult.mode },
    });
    void activityService.recordActivity({
      userId: user.id,
      userLabel: user.name || user.email,
      eventType: "user_registered",
      featureName: "auth",
      resourceType: "user",
      resourceId: user.id,
      status: "success",
    });

    const emailWarning =
      !autoActivate && !emailResult.delivered
        ? emailResult.errorCategory === "SMTP_NOT_CONFIGURED"
          ? "Verification email could not be sent because SMTP is not configured on the server."
          : `Verification email delivery failed (${emailResult.errorCategory || "SMTP_ERROR"}). Please check server email settings or try resending.`
        : null;

    res.status(201).json({
      success: true,
      message: autoActivate
        ? "Account created successfully."
        : emailResult.delivered
        ? "Registration successful. A 6-digit verification code and link have been sent to your email."
        : "Account created, but the verification email could not be delivered.",
      requiresEmailVerification: !autoActivate,
      emailDelivered: Boolean(emailResult.delivered),
      emailMode: emailResult.mode,
      ...(emailWarning ? { emailWarning } : {}),
      user: sanitizeUser(user, false),
      ...(process.env.NODE_ENV === "test" && process.env.EXPOSE_TEST_TOKENS === "true"
        ? { testVerificationToken: rawToken, testVerificationOtp: otpCode }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/verify-email
 * Supports both single-use verification link token ({ token }) and 6-digit OTP ({ email, otp|code }).
 */
router.post("/verify-email", recoveryLimiter, async (req, res, next) => {
  try {
    const { token, email, otp, code } = req.body || {};
    const otpInput = typeof otp === "string" ? otp.trim() : typeof code === "string" ? code.trim() : "";

    let verifiedUserId = null;

    if (otpInput) {
      const normEmail = authStore.normalizeEmail(email);
      if (!normEmail || !/^\d{6}$/.test(otpInput)) {
        return res.status(400).json({
          success: false,
          error: "Valid email address and 6-digit verification code are required.",
        });
      }
      const otpRes = await authStore.verifyEmailOtp({
        email: normEmail,
        otpHash: hashToken(otpInput),
      });
      if (!otpRes.ok) {
        if (otpRes.reason === "ALREADY_VERIFIED") {
          return res.status(200).json({
            success: true,
            alreadyVerified: true,
            message: "Your email is already verified. You can sign in.",
            user: sanitizeUser(otpRes.user, false),
          });
        }
        const errMap = {
          EXPIRED: "Verification code has expired. Please request a new code.",
          TOO_MANY_ATTEMPTS: "Too many invalid attempts. Please request a new verification code.",
          INVALID_CODE: "Invalid verification code.",
        };
        return res.status(400).json({
          success: false,
          code: otpRes.reason,
          error: errMap[otpRes.reason] || "Verification code is invalid.",
        });
      }
      verifiedUserId = otpRes.userId;
    } else if (token && typeof token === "string") {
      const consumed = await authStore.consumeVerificationToken(hashToken(token.trim()));
      if (!consumed || consumed.status === "NOT_FOUND") {
        return res.status(404).json({
          success: false,
          code: "TOKEN_NOT_FOUND",
          error: "Verification token was not found.",
        });
      }
      if (consumed.status === "ALREADY_USED") {
        return res.status(400).json({
          success: false,
          code: "TOKEN_ALREADY_USED",
          error: "This verification link has already been used.",
        });
      }
      if (consumed.status === "EXPIRED") {
        return res.status(400).json({
          success: false,
          code: "TOKEN_EXPIRED",
          error: "This verification link has expired. Please request a new one.",
        });
      }
      verifiedUserId = consumed.userId;
    } else {
      return res.status(400).json({
        success: false,
        error: "Verification token or 6-digit verification code is required.",
      });
    }

    const user = await authStore.markEmailVerified(verifiedUserId);
    if (!user) {
      return res.status(404).json({ success: false, error: "Account not found." });
    }

    await emailService.sendWelcomeEmail(user).catch(() => {});
    await authStore.recordSecurityAudit({
      actorUserId: user.id,
      targetUserId: user.id,
      action: "email_verified",
      resourceType: "user",
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });
    void activityService.recordActivity({
      userId: user.id,
      userLabel: user.name || user.email,
      eventType: "email_verified",
      featureName: "auth",
      resourceType: "user",
      resourceId: user.id,
      status: "success",
    });

    res.json({
      success: true,
      message: "Email verified successfully. You can now sign in.",
      user: sanitizeUser(user, false),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/resend-verification
 */
router.post("/resend-verification", recoveryLimiter, async (req, res, next) => {
  try {
    const normEmail = authStore.normalizeEmail(req.body?.email);
    if (!normEmail) {
      return res.status(400).json({ success: false, error: "Email address is required." });
    }

    const now = Date.now();
    const lastSent = resendCooldownMap.get(normEmail) || 0;
    if (now - lastSent < 60_000) {
      const waitSec = Math.ceil((60_000 - (now - lastSent)) / 1000);
      return res.status(429).json({
        success: false,
        retryAfterSeconds: waitSec,
        error: `Please wait ${waitSec}s before requesting another verification email.`,
      });
    }

    const user = await authStore.findUserByEmail(normEmail);
    if (!user) {
      resendCooldownMap.set(normEmail, now);
      return res.json({
        success: true,
        message: "If an unverified account exists for this email, a new verification code has been sent.",
      });
    }

    if (user.status === "active" && user.emailVerifiedAt) {
      return res.status(400).json({
        success: false,
        error: "This email address is already verified. Please sign in.",
      });
    }

    resendCooldownMap.set(normEmail, now);
    const rawToken = generateSecureToken(32);
    const otpCode = generateNumericOtp(6);
    await authStore.createVerificationToken(
      user.id,
      hashToken(rawToken),
      now + 10 * 60 * 1000,
      hashToken(otpCode),
      5
    );
    const emailResult = await emailService.sendVerificationEmail(user, rawToken, otpCode, {
      isResend: true,
    });

    if (!emailResult.delivered) {
      return res.status(503).json({
        success: false,
        emailDelivered: false,
        emailMode: emailResult.mode,
        errorCategory: emailResult.errorCategory,
        error:
          emailResult.errorCategory === "SMTP_NOT_CONFIGURED"
            ? "SMTP email service is not configured on the server. Set EMAIL_HOST, EMAIL_USER, and EMAIL_PASSWORD in backend/.env."
            : `Failed to send verification email (${emailResult.errorCategory || "SMTP_ERROR"}).`,
      });
    }

    res.json({
      success: true,
      emailDelivered: true,
      message: "A new 6-digit verification code and link have been sent to your email.",
      ...(process.env.NODE_ENV === "test" && process.env.EXPOSE_TEST_TOKENS === "true"
        ? { testVerificationToken: rawToken, testVerificationOtp: otpCode }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/email-status (safe non-secret SMTP diagnostics)
 */
router.get("/email-status", async (_req, res) => {
  const summary = emailService.getSmtpConfigSummary();
  const check = await emailService.verifySmtpConnection();
  res.json({
    success: true,
    smtp: summary,
    connection: check,
  });
});

/**
 * POST /api/auth/login
 */
router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const { email, password, rememberMe = false, totpCode, recoveryCode, adminOnly = false } = req.body || {};
    const normEmail = authStore.normalizeEmail(email);
    const ipAddress = getClientIp(req);
    const userAgent = req.headers["user-agent"] || "";

    if (!normEmail || !password || typeof password !== "string") {
      return res.status(400).json({ success: false, error: "Email and password are required." });
    }

    const user = await authStore.findUserByEmail(normEmail);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      await authStore.recordLoginHistory({
        userId: user ? user.id : null,
        emailAttempted: normEmail,
        ipAddress,
        userAgent,
        status: "failed",
        failureReason: "invalid_credentials",
      });
      return res.status(401).json({ success: false, error: "Invalid email or password." });
    }

    if (user.status === "suspended" || user.status === "disabled") {
      await authStore.recordLoginHistory({
        userId: user.id,
        emailAttempted: normEmail,
        ipAddress,
        userAgent,
        status: "blocked",
        failureReason: `account_${user.status}`,
      });
      return res.status(403).json({
        success: false,
        error: "Your account has been suspended or disabled. Please contact an administrator.",
      });
    }

    const requireVerified = process.env.REQUIRE_EMAIL_VERIFICATION !== "false";
    if (requireVerified && user.status === "pending_verification") {
      await authStore.recordLoginHistory({
        userId: user.id,
        emailAttempted: normEmail,
        ipAddress,
        userAgent,
        status: "blocked",
        failureReason: "email_not_verified",
      });
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        error: "Please verify your email address before signing in.",
      });
    }

    // Check 2FA if enabled
    const twoFactor = await authStore.getTwoFactor(user.id);
    const isTwoFactorEnabled = Boolean(twoFactor && twoFactor.enabledAt && twoFactor.secretEncrypted);
    if (isTwoFactorEnabled) {
      if (!totpCode && !recoveryCode) {
        return res.json({
          success: true,
          requiresTwoFactor: true,
          message: "Two-factor authentication code required.",
        });
      }

      let verified2fa = false;
      if (totpCode) {
        const decrypted = decryptSecret(twoFactor.secretEncrypted);
        verified2fa = Boolean(decrypted && verifyTotpCode(decrypted, totpCode));
      } else if (recoveryCode) {
        verified2fa = await authStore.consumeRecoveryCode(
          user.id,
          hashToken(String(recoveryCode).trim().toUpperCase())
        );
      }

      if (!verified2fa) {
        await authStore.recordLoginHistory({
          userId: user.id,
          emailAttempted: normEmail,
          ipAddress,
          userAgent,
          status: "failed",
          failureReason: "invalid_2fa",
        });
        return res.status(401).json({ success: false, error: "Invalid two-factor authentication code." });
      }
    }

    if (adminOnly) {
      const isAdminUser =
        user.role === "admin" ||
        user.role === "super_admin" ||
        (Array.isArray(user.roles) &&
          (user.roles.includes("admin") || user.roles.includes("super_admin")));
      if (!isAdminUser) {
        await authStore.recordLoginHistory({
          userId: user.id,
          emailAttempted: normEmail,
          ipAddress,
          userAgent,
          status: "blocked",
          failureReason: "admin_role_required",
        });
        await authStore.recordSecurityAudit({
          actorUserId: user.id,
          targetUserId: user.id,
          action: "admin_login_denied",
          resourceType: "user",
          resourceId: user.id,
          ipAddress,
        });
        return res.status(403).json({
          success: false,
          code: "ADMIN_ROLE_REQUIRED",
          error: "Access denied: Administrator permissions required.",
        });
      }
    }

    const authScope = adminOnly ? "admin" : "web";
    const session = await issueUserSession(req, res, user, Boolean(rememberMe), authScope);
    await authStore.recordLoginHistory({
      userId: user.id,
      emailAttempted: normEmail,
      ipAddress,
      userAgent,
      status: "success",
    });
    if (
      user.role === "admin" ||
      user.role === "super_admin" ||
      (Array.isArray(user.roles) &&
        (user.roles.includes("admin") || user.roles.includes("super_admin")))
    ) {
      await authStore.recordSecurityAudit({
        actorUserId: user.id,
        targetUserId: user.id,
        action: user.role === "super_admin" ? "super_admin_login" : "admin_login",
        resourceType: "session",
        resourceId: session.id,
        ipAddress,
      });
    }
    void activityService.recordActivity({
      userId: user.id,
      userLabel: user.name || user.email,
      eventType: "user_logged_in",
      featureName: "auth",
      resourceType: "session",
      resourceId: session.id,
      status: "success",
    });

    emailService
      .sendNewLoginNotification(user, { ipAddress, deviceName: parseDeviceName(userAgent) })
      .catch(() => {});

    res.json({
      success: true,
      user: sanitizeUser(user, isTwoFactorEnabled),
      sessionId: session.id,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/admin-invite/validate?token=...
 */
router.get("/admin-invite/validate", recoveryLimiter, async (req, res, next) => {
  try {
    const rawToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (!rawToken) {
      return res.status(400).json({ success: false, error: "Invitation token is required." });
    }
    const inv = await authStore.findAdminInvitationByTokenHash(hashToken(rawToken));
    if (!inv) {
      return res.status(404).json({ success: false, code: "INVITE_NOT_FOUND", error: "Invitation was not found." });
    }
    if (inv.status === "accepted") {
      return res.status(400).json({ success: false, code: "INVITE_ALREADY_USED", error: "This invitation has already been used." });
    }
    if (inv.status === "revoked") {
      return res.status(400).json({ success: false, code: "INVITE_REVOKED", error: "This invitation has been revoked." });
    }
    if (inv.status === "expired" || !inv.expiresAt || inv.expiresAt < Date.now()) {
      return res.status(400).json({ success: false, code: "INVITE_EXPIRED", error: "This invitation has expired." });
    }
    res.json({
      success: true,
      invitation: {
        email: inv.email,
        name: inv.name,
        roleName: inv.roleName,
        expiresAt: inv.expiresAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/admin-invite/accept
 */
router.post("/admin-invite/accept", recoveryLimiter, async (req, res, next) => {
  try {
    const { token, name, password, confirmPassword } = req.body || {};
    if (!token || typeof token !== "string" || !token.trim()) {
      return res.status(400).json({ success: false, error: "Invitation token is required." });
    }
    if (name !== undefined && (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 150)) {
      return res.status(400).json({ success: false, error: "Full name must be between 2 and 150 characters." });
    }
    if (!password || typeof password !== "string") {
      return res.status(400).json({ success: false, error: "Password is required." });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ success: false, error: "Passwords do not match." });
    }
    const pwError = validatePasswordStrength(password);
    if (pwError) {
      return res.status(400).json({ success: false, error: pwError });
    }

    const user = await authStore.acceptAdminInvitation({
      tokenHash: hashToken(token.trim()),
      name,
      passwordHash: hashPassword(password),
    });

    await authStore.recordSecurityAudit({
      actorUserId: user.id,
      targetUserId: user.id,
      action: "admin_invitation_accepted",
      resourceType: "user",
      resourceId: user.id,
      ipAddress: getClientIp(req),
      metadata: { role: user.role },
    });

    res.status(201).json({
      success: true,
      message: "Administrator account activated! You can now sign in at /admin.",
      user: sanitizeUser(user, false),
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, code: err.code, error: err.message });
    }
    next(err);
  }
});

/**
 * POST /api/auth/logout
 */
router.post("/logout", async (req, res, next) => {
  try {
    const scope = req.body?.scope === "admin" ? "admin" : getRequestAuthScope(req);
    if (req.sessionId && req.user) {
      await authStore.revokeSessionById(req.sessionId, req.user.id);
      const isAdminUser =
        req.user.role === "admin" ||
        req.user.role === "super_admin" ||
        (Array.isArray(req.user.roles) &&
          (req.user.roles.includes("admin") || req.user.roles.includes("super_admin")));
      await authStore.recordSecurityAudit({
        actorUserId: req.user.id,
        targetUserId: req.user.id,
        action: isAdminUser && scope === "admin" ? "admin_logout" : "user_logout",
        resourceType: "session",
        resourceId: req.sessionId,
        ipAddress: getClientIp(req),
      });
      void activityService.recordActivity({
        userId: req.user.id,
        userLabel: req.user.name || req.user.email,
        eventType: "user_logged_out",
        featureName: "auth",
        resourceType: "session",
        resourceId: req.sessionId,
        status: "success",
      });
    }
    clearAuthCookies(req, res, scope);
    res.json({ success: true, message: "Signed out successfully." });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/logout-all
 */
router.post("/logout-all", requireSessionAuth, csrfProtect, async (req, res, next) => {
  try {
    await authStore.revokeAllUserSessions(req.user.id, null);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "user_logout_all_devices",
      resourceType: "user",
      resourceId: req.user.id,
      ipAddress: getClientIp(req),
    });
    clearAuthCookies(req, res);
    res.json({ success: true, message: "Signed out from all devices." });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 */
router.get("/me", requireSessionAuth, async (req, res, next) => {
  try {
    const twoFactor = await authStore.getTwoFactor(req.user.id);
    const isTwoFactorEnabled = Boolean(twoFactor && twoFactor.enabledAt);
    res.json({
      success: true,
      user: sanitizeUser(req.user, isTwoFactorEnabled, twoFactor?.enabledAt || null),
      sessionId: req.sessionId || null,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/auth/profile
 */
router.put("/profile", requireSessionAuth, csrfProtect, async (req, res, next) => {
  try {
    const { name } = req.body || {};
    if (!name || typeof name !== "string" || name.trim().length < 2 || name.trim().length > 150) {
      return res.status(400).json({ success: false, error: "Name must be between 2 and 150 characters." });
    }
    const updated = await authStore.updateUserProfile(req.user.id, { name });
    const twoFactor = await authStore.getTwoFactor(req.user.id);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "profile_updated",
      resourceType: "user",
      resourceId: req.user.id,
      ipAddress: getClientIp(req),
    });
    res.json({ success: true, user: sanitizeUser(updated, Boolean(twoFactor?.enabledAt)) });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/forgot-password
 */
router.post("/forgot-password", recoveryLimiter, async (req, res, next) => {
  try {
    const normEmail = authStore.normalizeEmail(req.body?.email);
    if (!normEmail) {
      return res.status(400).json({ success: false, error: "Email address is required." });
    }

    const user = await authStore.findUserByEmail(normEmail);
    let testResetToken;
    if (user && user.status !== "suspended" && user.status !== "disabled") {
      const rawToken = generateSecureToken(32);
      const expiresAt = Date.now() + 30 * 60 * 1000; // 30 minutes
      await authStore.createPasswordResetToken(user.id, hashToken(rawToken), expiresAt);
      const resetEmailRes = await emailService.sendPasswordResetEmail(user, rawToken);
      if (!resetEmailRes.delivered) {
        console.warn(`[Forgot Password] Reset email not delivered (${resetEmailRes.errorCategory})`);
      }
      await authStore.recordSecurityAudit({
        actorUserId: user.id,
        targetUserId: user.id,
        action: "password_reset_requested",
        resourceType: "user",
        resourceId: user.id,
        ipAddress: getClientIp(req),
      });
      if (process.env.NODE_ENV === "test" && process.env.EXPOSE_TEST_TOKENS === "true") {
        testResetToken = rawToken;
      }
    }

    // Generic response prevents email enumeration
    res.json({
      success: true,
      message: "If an eligible account exists for this email, a password reset link has been sent.",
      ...(testResetToken ? { testResetToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/reset-password
 */
router.post("/reset-password", recoveryLimiter, async (req, res, next) => {
  try {
    const { token, newPassword, confirmPassword } = req.body || {};
    if (!token || typeof token !== "string") {
      return res.status(400).json({ success: false, error: "Reset token is required." });
    }

    const pwError = validatePasswordStrength(newPassword);
    if (pwError) {
      return res.status(400).json({ success: false, error: pwError });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, error: "Passwords do not match." });
    }

    const consumed = await authStore.consumePasswordResetToken(hashToken(token.trim()));
    if (!consumed) {
      return res.status(400).json({
        success: false,
        error: "Password reset token is invalid, expired, or has already been used.",
      });
    }

    await authStore.updateUserPassword(consumed.userId, hashPassword(newPassword));
    await authStore.revokeAllUserSessions(consumed.userId, null);

    const user = await authStore.findUserById(consumed.userId);
    if (user) {
      await emailService.sendPasswordChangedEmail(user).catch(() => {});
      await authStore.recordSecurityAudit({
        actorUserId: user.id,
        targetUserId: user.id,
        action: "password_reset_completed",
        resourceType: "user",
        resourceId: user.id,
        ipAddress: getClientIp(req),
      });
    }

    clearAuthCookies(req, res);
    res.json({
      success: true,
      message: "Password reset successful. All existing sessions have been signed out.",
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/change-password
 */
router.post("/change-password", requireSessionAuth, csrfProtect, async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!currentPassword || !verifyPassword(currentPassword, req.user.passwordHash)) {
      return res.status(401).json({ success: false, error: "Current password is incorrect." });
    }

    const pwError = validatePasswordStrength(newPassword);
    if (pwError) {
      return res.status(400).json({ success: false, error: pwError });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, error: "New passwords do not match." });
    }

    await authStore.updateUserPassword(req.user.id, hashPassword(newPassword));
    // Revoke all previous sessions & rotate current session ID for security
    await authStore.revokeAllUserSessions(req.user.id, null);
    const rotated = await issueUserSession(req, res, req.user, false);

    await emailService.sendPasswordChangedEmail(req.user).catch(() => {});
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "password_changed",
      resourceType: "user",
      resourceId: req.user.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      success: true,
      message: "Password updated and other sessions signed out.",
      sessionId: rotated.id,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/sessions
 */
router.get("/sessions", requireSessionAuth, async (req, res, next) => {
  try {
    const sessions = await authStore.listUserSessions(req.user.id);
    res.json({
      success: true,
      sessions: sessions.map((s) => ({
        ...s,
        isCurrent: String(s.id) === String(req.sessionId),
      })),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/auth/sessions/:id
 */
router.delete("/sessions/:id", requireSessionAuth, csrfProtect, async (req, res, next) => {
  try {
    const targetId = req.params.id;
    await authStore.revokeSessionById(targetId, req.user.id);
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "session_revoked",
      resourceType: "session",
      resourceId: targetId,
      ipAddress: getClientIp(req),
    });
    if (String(targetId) === String(req.sessionId)) {
      clearAuthCookies(req, res);
    }
    res.json({ success: true, message: "Session revoked." });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/2fa/setup
 */
router.post("/2fa/setup", requireSessionAuth, csrfProtect, recoveryLimiter, async (req, res, next) => {
  try {
    const { currentPassword } = req.body || {};
    if (!currentPassword || !verifyPassword(currentPassword, req.user.passwordHash)) {
      return res.status(401).json({ success: false, error: "Current password is required to set up 2FA." });
    }
    const secret = generateTotpSecret();
    const secretEncrypted = encryptSecret(secret);
    await authStore.upsertTwoFactor(req.user.id, { secretEncrypted, enabledAt: null });

    const otpauthUri = buildOtpAuthUri(req.user.email, secret, "ZyroChat");
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });

    res.json({
      success: true,
      secret,
      otpauthUri,
      qrCodeDataUrl,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/2fa/verify
 */
router.post("/2fa/verify", requireSessionAuth, csrfProtect, recoveryLimiter, async (req, res, next) => {
  try {
    const { code } = req.body || {};
    const record = await authStore.getTwoFactor(req.user.id);
    if (!record || !record.secretEncrypted) {
      return res.status(400).json({ success: false, error: "2FA setup has not been started." });
    }

    const secret = decryptSecret(record.secretEncrypted);
    if (!secret || !verifyTotpCode(secret, code)) {
      return res.status(400).json({ success: false, error: "Invalid verification code." });
    }

    const enabledAt = Date.now();
    await authStore.upsertTwoFactor(req.user.id, {
      secretEncrypted: record.secretEncrypted,
      enabledAt,
    });

    const recoveryCodes = generateRecoveryCodes(10);
    await authStore.replaceRecoveryCodes(
      req.user.id,
      recoveryCodes.map((c) => hashToken(c))
    );

    await emailService.sendTwoFactorStatusEmail(req.user, true).catch(() => {});
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "2fa_enabled",
      resourceType: "user",
      resourceId: req.user.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      success: true,
      message: "Two-factor authentication enabled.",
      recoveryCodes,
      enabledAt,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/2fa/recovery-codes/regenerate
 */
router.post("/2fa/recovery-codes/regenerate", requireSessionAuth, csrfProtect, recoveryLimiter, async (req, res, next) => {
  try {
    const { password, code } = req.body || {};
    if (!password || !verifyPassword(password, req.user.passwordHash)) {
      return res.status(401).json({ success: false, error: "Current password is incorrect." });
    }
    const record = await authStore.getTwoFactor(req.user.id);
    if (!record || !record.enabledAt || !record.secretEncrypted) {
      return res.status(400).json({ success: false, error: "Two-factor authentication is not enabled." });
    }
    const secret = decryptSecret(record.secretEncrypted);
    if (!secret || !verifyTotpCode(secret, code)) {
      return res.status(400).json({ success: false, error: "Valid 6-digit authenticator code is required." });
    }

    const recoveryCodes = generateRecoveryCodes(10);
    await authStore.replaceRecoveryCodes(
      req.user.id,
      recoveryCodes.map((c) => hashToken(c))
    );

    await emailService
      .sendSecurityAlertEmail(req.user, "Your ZyroChat 2FA recovery codes were regenerated. Previous unused codes are no longer valid.")
      .catch(() => {});
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "2fa_recovery_codes_regenerated",
      resourceType: "user",
      resourceId: req.user.id,
      ipAddress: getClientIp(req),
    });

    res.json({
      success: true,
      message: "New recovery codes generated. Previous codes have been invalidated.",
      recoveryCodes,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/2fa/disable
 */
router.post("/2fa/disable", requireSessionAuth, csrfProtect, recoveryLimiter, async (req, res, next) => {
  try {
    const { password, code, recoveryCode } = req.body || {};
    if (!password || !verifyPassword(password, req.user.passwordHash)) {
      return res.status(401).json({ success: false, error: "Password verification required to disable 2FA." });
    }

    const record = await authStore.getTwoFactor(req.user.id);
    if (record && record.enabledAt && record.secretEncrypted) {
      let verifiedSecondFactor = false;
      if (code) {
        const secret = decryptSecret(record.secretEncrypted);
        verifiedSecondFactor = Boolean(secret && verifyTotpCode(secret, code));
      } else if (recoveryCode) {
        verifiedSecondFactor = await authStore.consumeRecoveryCode(
          req.user.id,
          hashToken(String(recoveryCode).trim().toUpperCase())
        );
      }
      if (!verifiedSecondFactor) {
        return res.status(400).json({
          success: false,
          error: "A valid 6-digit authenticator code or unused recovery code is required to disable 2FA.",
        });
      }
    }

    await authStore.disableTwoFactor(req.user.id);
    await emailService.sendTwoFactorStatusEmail(req.user, false).catch(() => {});
    await authStore.recordSecurityAudit({
      actorUserId: req.user.id,
      targetUserId: req.user.id,
      action: "2fa_disabled",
      resourceType: "user",
      resourceId: req.user.id,
      ipAddress: getClientIp(req),
    });

    res.json({ success: true, message: "Two-factor authentication disabled." });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
