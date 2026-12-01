/**
 * Configurable SMTP Email Service for ZyroChat
 * - Uses nodemailer with explicit connection/greeting/socket timeouts
 * - Records safe, secret-free delivery diagnostics in MySQL email_delivery_logs
 * - Supports 6-digit OTP + clickable verification link templates (HTML + plain text)
 * - Never fakes successful email delivery when SMTP is unconfigured or fails
 */

const nodemailer = require("nodemailer");
const mysqlPool = require("../db/mysqlPool");
const templates = require("./emailTemplates");

let transporter = null;
let lastTransportSignature = "";

function isSmtpConfigured() {
  return Boolean(process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASSWORD);
}

function getSmtpConfigSummary() {
  return {
    configured: isSmtpConfigured(),
    host: process.env.EMAIL_HOST || null,
    port: Number(process.env.EMAIL_PORT || 587),
    secure: process.env.EMAIL_SECURE === "true" || Number(process.env.EMAIL_PORT || 587) === 465,
    from: process.env.EMAIL_FROM || process.env.EMAIL_USER || null,
  };
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;

  const sig = `${process.env.EMAIL_HOST}|${process.env.EMAIL_PORT || 587}|${process.env.EMAIL_USER}|${process.env.EMAIL_SECURE || ""}`;
  if (transporter && lastTransportSignature === sig) {
    return transporter;
  }

  const port = Number(process.env.EMAIL_PORT || 587);
  const secure = process.env.EMAIL_SECURE === "true" || port === 465;

  transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port,
    secure,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
    connectionTimeout: Number(process.env.EMAIL_CONNECTION_TIMEOUT_MS || 10000),
    greetingTimeout: Number(process.env.EMAIL_GREETING_TIMEOUT_MS || 10000),
    socketTimeout: Number(process.env.EMAIL_SOCKET_TIMEOUT_MS || 15000),
    tls: {
      rejectUnauthorized: process.env.EMAIL_TLS_REJECT_UNAUTHORIZED !== "false",
    },
  });
  lastTransportSignature = sig;
  return transporter;
}

function classifySmtpError(err) {
  const code = String(err?.code || "").toUpperCase();
  const responseCode = Number(err?.responseCode || 0);
  const msg = String(err?.message || "").toLowerCase();

  if (code === "EAUTH" || responseCode === 535 || msg.includes("invalid login") || msg.includes("authentication")) {
    return "AUTH_FAILED";
  }
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "EHOSTUNREACH") {
    return "CONNECTION_REFUSED";
  }
  if (code === "ETIMEDOUT" || code === "ESOCKET" || msg.includes("timeout")) {
    return "TIMEOUT";
  }
  if (code.includes("TLS") || code.includes("CERT") || msg.includes("certificate") || msg.includes("ssl")) {
    return "TLS_ERROR";
  }
  if (responseCode >= 550 && responseCode < 560) {
    return "RECIPIENT_REJECTED";
  }
  return "UNKNOWN_SMTP_ERROR";
}

async function logEmailAttempt({
  userId = null,
  recipientEmail,
  emailType,
  provider = "smtp",
  status,
  providerMessageId = null,
  failureCategory = null,
  errorMessage = null,
  retryCount = 0,
}) {
  if (!mysqlPool.isMysqlReady()) return;
  try {
    await mysqlPool.query(
      `INSERT INTO email_delivery_logs
       (user_id, recipient_email, email_type, provider, status, provider_message_id, failure_category, error_message, retry_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId ? Number(userId) : null,
        String(recipientEmail || "").slice(0, 255),
        String(emailType || "general").slice(0, 64),
        provider,
        status,
        providerMessageId ? String(providerMessageId).slice(0, 255) : null,
        failureCategory,
        errorMessage ? String(errorMessage).slice(0, 500) : null,
        retryCount,
      ]
    );
  } catch (logErr) {
    console.warn("[Email Diagnostics] Failed to persist email_delivery_logs:", logErr.message);
  }
}

async function verifySmtpConnection() {
  const smtp = getTransporter();
  if (!smtp) {
    return {
      ok: false,
      category: "SMTP_NOT_CONFIGURED",
      message: "EMAIL_HOST, EMAIL_USER, or EMAIL_PASSWORD is not configured in backend/.env.",
    };
  }
  try {
    await smtp.verify();
    return { ok: true, category: null, message: "SMTP server connection and authentication verified." };
  } catch (err) {
    return {
      ok: false,
      category: classifySmtpError(err),
      message: err.message,
    };
  }
}

function getFrontendBaseUrl() {
  return (process.env.FRONTEND_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

async function sendEmail({ to, subject, html, text, userId = null, emailType = "transactional" }) {
  const fromName = process.env.EMAIL_FROM_NAME || "ZyroChat Security";
  const fromAddr = process.env.EMAIL_FROM || process.env.EMAIL_USER || "noreply@zyrochat.local";
  const from = fromAddr.includes("<") ? fromAddr : `${fromName} <${fromAddr}>`;
  const smtp = getTransporter();

  if (!smtp) {
    const reason = "SMTP is not configured (missing EMAIL_HOST, EMAIL_USER, or EMAIL_PASSWORD).";
    if (process.env.NODE_ENV !== "test") {
      console.warn(`[Email Not Sent - SMTP Unconfigured] To: ${to} | Type: ${emailType} | Subject: ${subject}`);
    }
    await logEmailAttempt({
      userId,
      recipientEmail: to,
      emailType,
      status: "not_sent",
      failureCategory: "SMTP_NOT_CONFIGURED",
      errorMessage: reason,
    });
    return {
      delivered: false,
      mode: "unconfigured",
      errorCategory: "SMTP_NOT_CONFIGURED",
      errorMessage: reason,
    };
  }

  let lastErr = null;
  const maxRetries = 1;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const info = await smtp.sendMail({ from, to, subject, html, text });
      await logEmailAttempt({
        userId,
        recipientEmail: to,
        emailType,
        status: "sent",
        providerMessageId: info?.messageId || null,
        retryCount: attempt,
      });
      return {
        delivered: true,
        mode: "smtp",
        messageId: info?.messageId || null,
      };
    } catch (err) {
      lastErr = err;
      const category = classifySmtpError(err);
      if (category === "AUTH_FAILED" || category === "RECIPIENT_REJECTED") {
        break; // No point retrying bad credentials or rejected recipient
      }
    }
  }

  const category = classifySmtpError(lastErr);
  const safeMsg = lastErr?.message || "SMTP sendMail failed";
  console.error(`[Email Delivery Failed] To: ${to} | Type: ${emailType} | Category: ${category} | Error: ${safeMsg}`);

  await logEmailAttempt({
    userId,
    recipientEmail: to,
    emailType,
    status: "failed",
    failureCategory: category,
    errorMessage: safeMsg,
    retryCount: maxRetries,
  });

  return {
    delivered: false,
    mode: "smtp_failed",
    errorCategory: category,
    errorMessage: safeMsg,
  };
}

async function sendVerificationEmail(user, rawToken, otpCode = null, { isResend = false } = {}) {
  const verifyUrl = `${getFrontendBaseUrl()}/?verify_token=${encodeURIComponent(rawToken)}`;
  const { subject, html, text } = templates.registrationOtpTemplate({
    name: user.name,
    otpCode,
    verifyUrl,
    expiresMinutes: 10,
    isResend,
    supportEmail: process.env.SUPPORT_EMAIL || null,
  });

  return sendEmail({
    userId: user.id,
    emailType: isResend ? "email_verification_resend" : "email_verification",
    to: user.email,
    subject,
    text,
    html,
  });
}

async function sendWelcomeEmail(user) {
  const appUrl = getFrontendBaseUrl();
  const { subject, html, text } = templates.verificationSuccessTemplate({
    name: user.name,
    appUrl,
    supportEmail: process.env.SUPPORT_EMAIL || null,
  });
  return sendEmail({
    userId: user.id,
    emailType: "welcome",
    to: user.email,
    subject,
    text,
    html,
  });
}

async function sendPasswordResetEmail(user, rawToken, otpCode = null) {
  const resetUrl = `${getFrontendBaseUrl()}/?reset_token=${encodeURIComponent(rawToken)}`;
  const { subject, html, text } = templates.passwordResetTemplate({
    name: user.name,
    resetUrl,
    otpCode,
    expiresMinutes: 30,
    supportEmail: process.env.SUPPORT_EMAIL || null,
  });
  return sendEmail({
    userId: user.id,
    emailType: "password_reset",
    to: user.email,
    subject,
    text,
    html,
  });
}

async function sendPasswordChangedEmail(user) {
  const { subject, html, text } = templates.passwordChangedTemplate({
    name: user.name,
    supportEmail: process.env.SUPPORT_EMAIL || null,
  });
  return sendEmail({
    userId: user.id,
    emailType: "password_changed",
    to: user.email,
    subject,
    text,
    html,
  });
}

async function sendNewLoginNotification(user, { ipAddress, deviceName }) {
  return sendEmail({
    userId: user.id,
    emailType: "new_login",
    to: user.email,
    subject: "New sign-in to your ZyroChat account",
    text: `Hello ${user.name},\n\nA new sign-in occurred on your ZyroChat account.\nDevice: ${deviceName || "Unknown"}\nIP Address: ${ipAddress || "Unknown"}\nTime (UTC): ${new Date().toISOString()}`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:540px;margin:auto;padding:28px;background:#0f131f;color:#e2e8f0;border-radius:16px;">
      <h2 style="color:#22d3ee;margin-top:0;">New Sign-In Detected</h2>
      <p>Hi ${user.name},</p>
      <p>A new session was created for your account:</p>
      <ul>
        <li><strong>Device:</strong> ${deviceName || "Unknown"}</li>
        <li><strong>IP:</strong> ${ipAddress || "Unknown"}</li>
        <li><strong>Time (UTC):</strong> ${new Date().toISOString()}</li>
      </ul>
    </div>`,
  });
}

async function sendTwoFactorStatusEmail(user, enabled) {
  return sendEmail({
    userId: user.id,
    emailType: "two_factor_changed",
    to: user.email,
    subject: enabled
      ? "Two-factor authentication enabled on ZyroChat"
      : "Two-factor authentication disabled on ZyroChat",
    text: `Hello ${user.name},\n\nTwo-factor authentication on your ZyroChat account was ${enabled ? "enabled" : "disabled"}. If you did not perform this action, change your password immediately.`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:540px;margin:auto;padding:28px;background:#0f131f;color:#e2e8f0;border-radius:16px;">
      <h2 style="color:#22d3ee;margin-top:0;">Two-Factor Authentication ${enabled ? "Enabled" : "Disabled"}</h2>
      <p>Hi ${user.name},</p>
      <p>Two-factor authentication on your ZyroChat account has been <strong>${enabled ? "enabled" : "disabled"}</strong>.</p>
    </div>`,
  });
}

async function sendAdminInvitationEmail({ name, email, roleName, rawToken, invitedByName, expiresHours = 48 }) {
  const inviteUrl = `${getFrontendBaseUrl()}/admin/accept-invite?invite_token=${encodeURIComponent(rawToken)}`;
  const safeName = name || email;
  const roleLabel = roleName === "super_admin" ? "Super Administrator" : "Administrator";
  return sendEmail({
    userId: null,
    emailType: "admin_invitation",
    to: email,
    subject: `You're invited to ZyroChat Admin Portal (${roleLabel})`,
    text: `Hello ${safeName},\n\n${invitedByName || "A Super Administrator"} has invited you to join the ZyroChat Admin Portal as ${roleLabel}.\n\nComplete your registration within ${expiresHours} hours using this single-use link:\n${inviteUrl}\n\nIf you did not expect this invitation, you can ignore this email.`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:auto;padding:28px;background:#0f131f;color:#e2e8f0;border-radius:16px;border:1px solid #1e293b;">
      <h2 style="color:#f59e0b;margin-top:0;">ZyroChat Admin Portal Invitation</h2>
      <p>Hello ${safeName},</p>
      <p><strong>${invitedByName || "A Super Administrator"}</strong> has invited you to join ZyroChat as <strong>${roleLabel}</strong>.</p>
      <p>Click the button below to set your password and activate your administrator account (expires in ${expiresHours} hours):</p>
      <p style="margin:24px 0;">
        <a href="${inviteUrl}" style="display:inline-block;padding:12px 22px;background:#d97706;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:600;">
          Complete Admin Registration
        </a>
      </p>
      <p style="font-size:12px;color:#94a3b8;word-break:break-all;">Or copy this link: ${inviteUrl}</p>
    </div>`,
  });
}

async function sendAccountSuspendedEmail(user, { reason = "", suspendedAt = Date.now() } = {}) {
  const supportEmail = process.env.SUPPORT_EMAIL || process.env.EMAIL_USER || "support@zyrochat.local";
  const dateStr = new Date(suspendedAt).toUTCString();
  const safeReason = (reason && String(reason).trim()) || "Administrative / policy review";
  return sendEmail({
    userId: user.id,
    emailType: "account_suspended",
    to: user.email,
    subject: "Your ZyroChat Account Has Been Suspended",
    text: `Hello ${user.name || user.email},\n\nYour ZyroChat account has been temporarily suspended by our administration team.\n\nSuspension Details:\n- Account: ${user.email}\n- Reason: ${safeReason}\n- Date: ${dateStr}\n\nIf you believe this action was taken by mistake, please contact our support team at ${supportEmail}.\n\nThank you,\nZyroChat Support Team`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:auto;padding:28px;background:#0f131f;color:#e2e8f0;border-radius:16px;border:1px solid #1e293b;">
      <h2 style="color:#f43f5e;margin-top:0;">Account Suspended</h2>
      <p>Hello ${user.name || user.email},</p>
      <p>Your ZyroChat account has been temporarily suspended by our administration team.</p>
      <div style="background:#111827;border:1px solid #334155;border-radius:12px;padding:16px;margin:18px 0;">
        <p style="margin:4px 0;"><strong>Account:</strong> ${user.email}</p>
        <p style="margin:4px 0;"><strong>Reason:</strong> ${safeReason}</p>
        <p style="margin:4px 0;"><strong>Date:</strong> ${dateStr}</p>
      </div>
      <p>If you believe this action was taken by mistake, please contact our support team at <a href="mailto:${supportEmail}" style="color:#22d3ee;">${supportEmail}</a>.</p>
      <p style="color:#94a3b8;font-size:12px;margin-top:20px;">Thank you,<br/>ZyroChat Support Team</p>
    </div>`,
  });
}

async function sendAccountRestoredEmail(user) {
  const appUrl = getFrontendBaseUrl();
  return sendEmail({
    userId: user.id,
    emailType: "account_restored",
    to: user.email,
    subject: "Your ZyroChat Account Has Been Restored",
    text: `Hello ${user.name || user.email},\n\nYour ZyroChat account (${user.email}) has been restored and is now active.\n\nYou can sign in again at: ${appUrl}\n\nThank you,\nZyroChat Support Team`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:auto;padding:28px;background:#0f131f;color:#e2e8f0;border-radius:16px;border:1px solid #1e293b;">
      <h2 style="color:#10b981;margin-top:0;">Account Restored</h2>
      <p>Hello ${user.name || user.email},</p>
      <p>Your ZyroChat account (<strong>${user.email}</strong>) has been restored and is now active.</p>
      <p style="margin:20px 0;"><a href="${appUrl}" style="display:inline-block;padding:10px 20px;background:#0891b2;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:600;">Open ZyroChat</a></p>
      <p style="color:#94a3b8;font-size:12px;">Thank you,<br/>ZyroChat Support Team</p>
    </div>`,
  });
}

async function sendSecurityAlertEmail(user, summary) {
  return sendEmail({
    userId: user.id,
    emailType: "security_alert",
    to: user.email,
    subject: "ZyroChat Security Notification",
    text: `Hello ${user.name || user.email},\n\n${summary}\n\nTime (UTC): ${new Date().toISOString()}\n\nIf you did not authorize this change, please reset your password immediately.`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:auto;padding:28px;background:#0f131f;color:#e2e8f0;border-radius:16px;border:1px solid #1e293b;">
      <h2 style="color:#f59e0b;margin-top:0;">ZyroChat Security Notification</h2>
      <p>Hello ${user.name || user.email},</p>
      <p>${summary}</p>
      <p style="font-size:12px;color:#94a3b8;">Time (UTC): ${new Date().toISOString()}</p>
      <p style="font-size:12px;color:#94a3b8;">If you did not authorize this change, please reset your password immediately.</p>
    </div>`,
  });
}

module.exports = {
  isSmtpConfigured,
  getSmtpConfigSummary,
  verifySmtpConnection,
  sendEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
  sendNewLoginNotification,
  sendTwoFactorStatusEmail,
  sendAdminInvitationEmail,
  sendAccountSuspendedEmail,
  sendAccountRestoredEmail,
  sendSecurityAlertEmail,
};
