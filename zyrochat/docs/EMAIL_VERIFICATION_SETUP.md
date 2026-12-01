# ZyroChat Email Verification Setup & Troubleshooting Guide

## 1. Root Cause of Verification Email Non-Delivery

During the audit of `backend/.env`, `backend/services/emailService.js`, and `backend/routes/authRoutes.js`, two issues were identified and resolved:

1. **Missing SMTP Configuration & Silent Error Swallowing**:
   - `backend/.env` had no `EMAIL_HOST`, `EMAIL_USER`, or `EMAIL_PASSWORD` configured.
   - `authRoutes.js` previously called `emailService.sendVerificationEmail(...).catch(() => {})`, silently discarding SMTP failures and returning HTTP `201` without indicating that no email was sent.
2. **6-Digit OTP Verification Code + Brute-Force Protection**:
   - Added cryptographically secure 6-digit OTP generation (`crypto.randomInt(100000, 1000000)`) alongside the single-use verification link.
   - Only `SHA-256` hashes (`token_hash` and `otp_hash`) are stored in `email_verification_tokens`.
   - Added 15-minute OTP expiration, automatic invalidation of prior unused codes on resend, 60-second resend cooldown, and 5-attempt lockout (`attempts` / `max_attempts`).
   - Added `email_delivery_logs` MySQL table for safe server-side diagnostics without logging passwords or raw OTPs/tokens.

---

## 2. SMTP Configuration (`backend/.env`)

Add your real SMTP credentials in `backend/.env`:

```env
APP_URL=http://localhost:5173
FRONTEND_URL=http://localhost:5173
REQUIRE_EMAIL_VERIFICATION=true

EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your_sender_email@gmail.com
EMAIL_PASSWORD=your_16_char_app_password
EMAIL_FROM="ZyroChat Security <your_sender_email@gmail.com>"
EMAIL_FROM_NAME="ZyroChat Security"
```

- **Gmail**: Enable 2-Step Verification and generate an **App Password** (do not use your regular Gmail password). Use `EMAIL_HOST=smtp.gmail.com`, `EMAIL_PORT=587`, `EMAIL_SECURE=false` (STARTTLS) or `465` with `EMAIL_SECURE=true`.
- **Mailtrap / Brevo / SendGrid / Postmark**: Use the provider's SMTP host, port (`587` or `2525`), username, and API key/password.

---

## 3. Verifying SMTP Health

With the backend running, call:

```bash
curl http://localhost:5000/api/auth/email-status
```

This checks `getSmtpConfigSummary()` and runs `nodemailer`'s `transporter.verify()`, reporting `AUTH_FAILED`, `CONNECTION_REFUSED`, `TIMEOUT`, `TLS_ERROR`, or `SMTP_NOT_CONFIGURED` without exposing credentials.

---

## 4. Inbox Delivery & Domain Authentication Checklist

Even when an SMTP server accepts a message (`250 OK`), inbox placement depends on:

1. **Spam / Promotions Folder**: Check the recipient's Spam/Junk folder during testing.
2. **`EMAIL_FROM` Alignment**: `EMAIL_FROM` should match your authenticated `EMAIL_USER` or a verified sending domain.
3. **SPF, DKIM, and DMARC**: For custom domains in production, ensure DNS `TXT` records publish valid SPF (`v=spf1 ...`), DKIM public key, and DMARC (`v=DMARC1; p=quarantine; ...`) policies.
4. **Provider Logs**: Check `SELECT * FROM email_delivery_logs ORDER BY created_at DESC LIMIT 20;` in MySQL alongside your SMTP provider's activity dashboard.
