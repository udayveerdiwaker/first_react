/**
 * Responsive HTML & Plain-Text Email Templates for ZyroChat
 * Separated cleanly from SMTP transport/business logic.
 */

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapLayout({ title, preheader, bodyHtml, supportEmail }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#07090f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e2e8f0;">
  <span style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader || title)}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#07090f;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#0f131f;border:1px solid #1e293b;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 16px;border-bottom:1px solid #1e293b;">
              <div style="font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#22d3ee;">ZyroChat AI Workspace</div>
              <h1 style="margin:8px 0 0;font-size:20px;line-height:1.3;color:#ffffff;">${escapeHtml(title)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;font-size:14px;line-height:1.6;color:#cbd5e1;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 24px;border-top:1px solid #1e293b;font-size:12px;line-height:1.5;color:#64748b;">
              Security Notice: Never share verification codes, reset tokens, or passwords with anyone. ZyroChat support will never ask for your code.
              ${supportEmail ? `<br />Support: ${escapeHtml(supportEmail)}` : ""}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function registrationOtpTemplate({ name, otpCode, verifyUrl, expiresMinutes = 10, isResend = false, supportEmail }) {
  const safeName = escapeHtml(name || "there");
  const title = isResend ? "Your new ZyroChat verification code" : "Verify your ZyroChat email address";
  const subject = otpCode ? `${otpCode} is your ZyroChat verification code` : title;

  const otpHtml = otpCode
    ? `<div style="margin:20px 0;padding:18px;background:#131b2e;border:1px solid #1e3a5f;border-radius:12px;text-align:center;">
         <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:8px;">One-Time Verification Code</div>
         <div style="font-size:34px;font-weight:700;letter-spacing:8px;color:#22d3ee;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(otpCode)}</div>
         <div style="font-size:12px;color:#94a3b8;margin-top:8px;">Expires in ${expiresMinutes} minutes • Single-use</div>
       </div>`
    : "";

  const html = wrapLayout({
    title,
    preheader: otpCode ? `Your ZyroChat verification code is ${otpCode}` : title,
    supportEmail,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 16px;">${
        isResend
          ? "Here is your new ZyroChat verification code. Any previous unused code has been invalidated."
          : "Welcome to ZyroChat! Enter the verification code below (or click the button) to verify your email address."
      }</p>
      ${otpHtml}
      ${
        verifyUrl
          ? `<p style="margin:24px 0;text-align:center;"><a href="${escapeHtml(verifyUrl)}" style="display:inline-block;background:#0891b2;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;">Verify Email Address</a></p>`
          : ""
      }
      <p style="margin:0;font-size:12px;color:#94a3b8;">If you did not create a ZyroChat account, you can safely ignore this email.</p>
    `,
  });

  const text = `Hello ${name || "there"},\n\n${
    isResend ? "Your new ZyroChat verification code" : "Your ZyroChat verification code"
  } (expires in ${expiresMinutes} minutes): ${otpCode || ""}\n\n${
    verifyUrl ? `Or verify via link: ${verifyUrl}\n\n` : ""
  }Security notice: Never share this code with anyone.`;

  return { subject, html, text };
}

function verificationSuccessTemplate({ name, appUrl, supportEmail }) {
  const safeName = escapeHtml(name || "there");
  const subject = "Email verified — Welcome to ZyroChat";
  const html = wrapLayout({
    title: "Email Verified Successfully",
    preheader: "Your ZyroChat account is now active.",
    supportEmail,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 18px;">Your email address has been verified and your ZyroChat AI Workspace account is now active.</p>
      <p style="margin:24px 0;text-align:center;"><a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#0891b2;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;">Sign In to ZyroChat</a></p>
    `,
  });
  const text = `Hello ${name || "there"},\n\nYour email is verified and your ZyroChat account is active. Open ZyroChat: ${appUrl}`;
  return { subject, html, text };
}

function passwordResetTemplate({ name, resetUrl, otpCode, expiresMinutes = 30, supportEmail }) {
  const safeName = escapeHtml(name || "there");
  const subject = otpCode ? `${otpCode} is your ZyroChat password reset code` : "Reset your ZyroChat password";
  const otpHtml = otpCode
    ? `<div style="margin:20px 0;padding:18px;background:#131b2e;border:1px solid #1e3a5f;border-radius:12px;text-align:center;">
         <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:8px;">Password Reset Code</div>
         <div style="font-size:32px;font-weight:700;letter-spacing:8px;color:#22d3ee;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(otpCode)}</div>
         <div style="font-size:12px;color:#94a3b8;margin-top:8px;">Expires in ${expiresMinutes} minutes • Single-use</div>
       </div>`
    : "";

  const html = wrapLayout({
    title: "Password Reset Request",
    preheader: "Reset your ZyroChat password",
    supportEmail,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 16px;">We received a request to reset your ZyroChat password. This code/link expires in ${expiresMinutes} minutes and can only be used once.</p>
      ${otpHtml}
      <p style="margin:24px 0;text-align:center;"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#0891b2;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:600;">Reset Password</a></p>
      <p style="margin:0;font-size:12px;color:#94a3b8;">If you did not request a password reset, ignore this email — your password remains unchanged.</p>
    `,
  });
  const text = `Hello ${name || "there"},\n\nReset your ZyroChat password (expires in ${expiresMinutes} minutes):\n${
    otpCode ? `Reset code: ${otpCode}\n` : ""
  }Reset link: ${resetUrl}\n\nIf you did not request this, ignore this email.`;
  return { subject, html, text };
}

function passwordChangedTemplate({ name, supportEmail }) {
  const safeName = escapeHtml(name || "there");
  const subject = "Your ZyroChat password was changed";
  const html = wrapLayout({
    title: "Password Changed",
    preheader: "Your ZyroChat password was updated.",
    supportEmail,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hi ${safeName},</p>
      <p style="margin:0 0 12px;">Your ZyroChat password was just updated and all previous sessions were signed out for your security.</p>
      <p style="margin:0;font-size:12px;color:#94a3b8;">If you did not make this change, reset your password immediately or contact your administrator.</p>
    `,
  });
  const text = `Hello ${name || "there"},\n\nYour ZyroChat password was updated and all previous sessions were revoked.`;
  return { subject, html, text };
}

module.exports = {
  registrationOtpTemplate,
  verificationSuccessTemplate,
  passwordResetTemplate,
  passwordChangedTemplate,
};
