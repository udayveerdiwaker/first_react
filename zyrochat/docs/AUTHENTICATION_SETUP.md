# ZyroChat MySQL Authentication & Security Setup Guide

This document describes the complete authentication, authorization, session management, 2FA, and MySQL persistence architecture implemented in **ZyroChat**.

---

## 1. Architecture Overview

- **Backend**: Express 5 (`backend/index.js`) with credentialed CORS (`credentials: true`), security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security` in production), and cookie + CSRF protection (`backend/middleware/auth.js`).
- **Persistence**:
  - **Primary (Production / MySQL)**: `mysql2/promise` connection pool (`backend/db/mysqlPool.js`) executing parameterized queries against the normalized 12-table InnoDB `utf8mb4` schema (`database/zyrochat_auth_schema.sql`).
  - **Fallback (Local Dev / Automated Tests)**: If `MYSQL_HOST`, `MYSQL_DATABASE`, and `MYSQL_USER` are not configured, `backend/services/authStore.js` transparently falls back to the local encrypted/JSON store (`backend/db/schema.js`) so development and unit tests run without requiring a live MySQL daemon.
- **Frontend**:
  - `src/context/AuthContext.tsx` manages session restoration (`GET /api/auth/me`), logout, and `?verify_token=` / `?reset_token=` URL flows without storing tokens in `localStorage` or `sessionStorage`.
  - `src/utils/csrf.ts` (`authFetch`) attaches `credentials: "include"` and the `X-CSRF-Token` header on state-changing requests.
  - `src/components/auth/ProtectedRoute.tsx` prevents flashing private workspace UI during session verification and enforces login when `VITE_REQUIRE_AUTH=true`.
  - `src/components/auth/AuthModalPages.tsx` provides Login, Registration, Email Verification, Forgot/Reset Password, and TOTP / Recovery Code 2FA modals.
  - `src/components/auth/SecuritySettingsModal.tsx` provides Profile, Change Password, Active Session Management, and TOTP 2FA setup/disable.
  - `src/components/AdminDashboardModal.tsx` provides user status filtering (`all`, `active`, `pending_verification`, `suspended`), role switching (`user`/`admin`), session revocation, Login History, and Security Event logs.

---

## 2. Database Schema & Migrations

The normalized schema in `database/zyrochat_auth_schema.sql` defines 12 tables:

1. `users` — accounts, `scrypt` password hashes, status (`pending_verification`, `active`, `suspended`), failed login counters, `locked_until`
2. `roles` — seeded `user` and `admin` roles
3. `permissions` — granular RBAC permissions (`chat:use`, `image:generate`, `files:upload`, `workspace:manage`, `admin:users:read`, `admin:users:write`, `admin:audit:read`, `admin:metrics:read`, `admin:system:manage`)
4. `role_permissions` — role-to-permission mapping
5. `user_roles` — user-to-role assignments
6. `user_sessions` — hashed session tokens (`SHA-256`), CSRF tokens, IP, user-agent, expiry, `last_seen_at`, `revoked_at`
7. `email_verification_tokens` — hashed single-use email verification tokens (24h TTL)
8. `password_reset_tokens` — hashed single-use password reset tokens (30m TTL)
9. `user_two_factor_auth` — AES-256-GCM encrypted TOTP secret and enabled state
10. `user_recovery_codes` — hashed single-use 2FA recovery codes
11. `login_history` — successful and failed login audit trail
12. `security_audit_logs` — security events (registration, verification, password changes, 2FA, session revocations, admin actions)

### Running Migrations

1. Create a MySQL database (e.g., `CREATE DATABASE zyrochat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`).
2. Configure `backend/.env` from `backend/.env.example` (`MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`).
3. Run the migration script:
   ```bash
   node backend/db/migrations/001_auth_schema.js
   ```
   Or import `database/zyrochat_auth_schema.sql` directly using the `mysql` CLI.

---

## 3. Provisioning the Initial Admin Account

No default admin credentials are hardcoded in the repository. Provision an administrator securely via CLI:

```bash
node backend/scripts/createAdmin.js --email admin@yourdomain.com --name "Platform Admin"
```

The script prompts securely for a strong password (or accepts `--password` via CI/automation) and creates an active, email-verified user with the `admin` role.

---

## 4. Environment Configuration

Copy `backend/.env.example` to `backend/.env` and `.env.example` to `.env`:

- **Strict Production Auth**:
  - Backend: `AUTH_STRICT=true` (rejects unauthenticated requests to protected routes)
  - Frontend: `VITE_REQUIRE_AUTH=true` (gates the workspace behind `<ProtectedRoute />`)
- **Cryptography Secrets**:
  - Set `SESSION_SECRET` and `ENCRYPTION_KEY` to independent 64-character random hex strings (`openssl rand -hex 32`).
- **SMTP Email**:
  - Set `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, and `EMAIL_FROM` for verification, password reset, and security alert emails. When SMTP is omitted in development, `emailService.js` logs a safe preview notice without failing registration.

---

## 5. Security Controls Summary

- **Passwords**: `crypto.scrypt` with per-user 16-byte random salt and timing-safe comparison (`crypto.timingSafeEqual`); minimum 8 chars with uppercase, lowercase, number, and symbol.
- **Sessions**: `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie storing an opaque token; only its `SHA-256` hash is stored in `user_sessions`.
- **CSRF**: Double-submit/session-bound `X-CSRF-Token` verified on state-changing requests via `csrfProtect`.
- **2FA**: RFC 6238 TOTP secrets encrypted at rest with AES-256-GCM; 8 hashed single-use recovery codes generated on enablement.
- **Brute-Force Protection**: IP/route rate limiting plus per-account lockout after repeated failed logins, recorded in `login_history`.
