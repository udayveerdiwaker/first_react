/**
 * SMTP & OTP Verification Diagnostic Script for ZyroChat
 * Usage:
 *   node backend/scripts/testEmailAndAuth.js
 *   node backend/scripts/testEmailAndAuth.js --send-to your@email.com
 */

const path = require("path");
const assert = require("assert");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), override: true });

const emailService = require("../services/emailService");
const templates = require("../services/emailTemplates");
const { generateNumericOtp, hashToken, timingSafeHexEqual } = require("../utils/cryptoSecurity");

async function main() {
  // 1. Verify OTP primitives & templates
  const otp = generateNumericOtp(6);
  assert(/^\d{6}$/.test(otp), "OTP must be 6 digits");
  const h1 = hashToken(otp);
  assert(timingSafeHexEqual(h1, hashToken(otp)), "SHA-256 OTP hash must verify");
  assert(!timingSafeHexEqual(h1, hashToken("000000")), "Wrong OTP hash must reject");

  const regTpl = templates.registrationOtpTemplate({
    name: "Test User",
    otpCode: otp,
    verifyUrl: "http://localhost:5173/?verify_token=sample",
    expiresMinutes: 10,
  });
  assert(regTpl.html.includes(otp) && regTpl.text.includes(otp), "Registration template renders OTP");

  const resendTpl = templates.registrationOtpTemplate({
    name: "Test User",
    otpCode: otp,
    verifyUrl: "http://localhost:5173/?verify_token=sample",
    expiresMinutes: 10,
    isResend: true,
  });
  assert(resendTpl.html.includes("invalidated"), "Resend template mentions invalidation");

  // 2. Check SMTP configuration & live transporter verification
  const summary = emailService.getSmtpConfigSummary();
  console.log("1. SMTP Config:", JSON.stringify(summary));

  const verify = await emailService.verifySmtpConnection();
  console.log("2. SMTP Verify:", JSON.stringify(verify));

  const sendToIdx = process.argv.indexOf("--send-to");
  if (sendToIdx !== -1 && process.argv[sendToIdx + 1]) {
    const recipient = process.argv[sendToIdx + 1].trim();
    const res = await emailService.sendVerificationEmail(
      { id: 0, name: "ZyroChat Tester", email: recipient },
      "diagnostic-token-not-for-login",
      otp
    );
    console.log("3. Real Email Send Result:", JSON.stringify(res));
    if (!res.delivered) {
      process.exit(1);
    }
  } else {
    console.log("3. Real Email Send: skipped (pass --send-to <your-email> to test live inbox delivery)");
  }
}

main().catch((err) => {
  console.error("[Email/Auth Diagnostic Failed]:", err.message);
  process.exit(1);
});
