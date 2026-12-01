# ZyroChat Complete MySQL Integration Guide

## 1. Architecture Overview

ZyroChat uses **MySQL (InnoDB, `utf8mb4`, UTC `DATETIME(3)`)** via `mysql2/promise` (`backend/db/mysqlPool.js`) as the single source of truth for all persistent user and application data:

- **Connection Pool**: Parameterized queries, explicit `connectTimeout`, `withTransaction()` support, and `DB_STRICT` enforcement (`assertMysqlAvailable()`), refusing silent JSON fallback when MySQL is configured or `DB_STRICT=true`.
- **Authentication & RBAC**: `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `email_verification_tokens`, `password_reset_tokens`, `user_two_factor_auth`, `user_recovery_codes`, `login_history`, `security_audit_logs`.
- **Core Application Data**: `conversations`, `messages`, `workspaces`, `workspace_members`, `projects`, `image_generations`, `uploaded_files`, `user_preferences`, `email_delivery_logs`.
- **Secondary Feature Collections**: `app_records` (`knowledge_bases`, `knowledge_documents`, `knowledge_chunks`, `workflows`, `workflow_runs`, `connectors`, `research_sessions`, `artifacts`, `artifact_versions`, `feedback`, `usage_events`, `audit_logs`, `system_errors`, `generations`).

## 2. Backend APIs

- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/verify-email` (6-digit OTP & token), `POST /api/auth/resend-verification`, `GET /api/auth/email-status`
- **Conversations & Messages**: `GET /api/chat/conversations` (paginated + batched message loading + search `?q=`), `GET /api/chat/conversations/:id`, `POST /api/chat/conversations`, `PUT /api/chat/conversations/:id` (rename/archive), `DELETE /api/chat/conversations/:id`, `POST /api/chat/messages`, `PUT /api/chat/messages/:id`, `DELETE /api/chat/messages/:id`
- **Workspaces & Projects**: `GET/POST/PUT/DELETE /api/workspaces`, `GET /api/workspaces/projects/list`, `POST /api/workspaces/projects`, `DELETE /api/workspaces/projects/:projectId`
- **Files**: `POST /api/files/upload`, `GET /api/files`, `GET /api/files/:id`, `DELETE /api/files/:id` (strict `user_id` ownership check)
- **User Settings**: `GET/PUT /api/user/settings` (and `/api/preferences`)
- **Automated Cleanup**: Expired sessions and verification/reset tokens older than 7 days are purged automatically via `appDataStore.cleanupExpiredRecords()`.

## 3. XAMPP Setup

1. Start **MySQL** in XAMPP (`127.0.0.1:3306`).
2. Configure `backend/.env` with `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `DB_STRICT=true`.
3. Inspect your existing schema: `node backend/db/migrations/verifySchema.js`.
4. Apply incremental application tables: `node backend/db/migrations/002_app_data_schema.js`.
