# ZyroChat Database Architecture

ZyroChat uses **MySQL (InnoDB, `utf8mb4_unicode_ci`, UTC `DATETIME(3)`)** via `mysql2/promise` (`backend/db/mysqlPool.js`) as its primary persistent database.

## 1. Authentication & RBAC Tables (`database/zyrochat_auth_schema.sql`)

| Table | Purpose |
| --- | --- |
| `users` | User accounts, `scrypt` password hashes, account `status`, `email_verified_at`, failed login counters & lockout (`locked_until`) |
| `roles` | Seeded roles (`user`, `admin`) |
| `permissions` | Granular permissions (`chat:use`, `image:generate`, `files:upload`, `workspace:manage`, `admin:*`) |
| `role_permissions` | Many-to-many role-to-permission mappings |
| `user_roles` | User-to-role assignments |
| `user_sessions` | Active `HttpOnly` cookie session records (`SHA-256` `session_token_hash`, IP, device, `last_activity_at`, `expires_at`, `revoked_at`) |
| `email_verification_tokens` | Single-use hashed verification link tokens (`token_hash`) and 6-digit OTP hashes (`otp_hash`), `attempts`, `max_attempts`, `expires_at`, `used_at` |
| `password_reset_tokens` | Single-use hashed password reset tokens (`30m` TTL) |
| `user_two_factor_auth` | AES-256-GCM encrypted TOTP secrets and enablement state |
| `user_recovery_codes` | Hashed single-use 2FA recovery codes |
| `login_history` | Successful and failed sign-in attempts with IP and failure reason |
| `security_audit_logs` | Security audit trail for registration, verification, password resets, 2FA, session revocations, and admin actions |

## 2. Application Data Tables (`database/migrations/002_app_data_schema.sql`)

| Table | Purpose |
| --- | --- |
| `workspaces` | Team/personal workspaces with `owner_id` FK and `settings_json` |
| `workspace_members` | Per-workspace RBAC membership (`owner`, `admin`, `member`, `viewer`) |
| `projects` | Custom workspace projects and system instructions (`user_id`, `workspace_id`) |
| `conversations` | Chat conversations scoped by `user_id` and `workspace_id`, including branching & archive flags |
| `messages` | Chat messages linked by `conversation_id` FK (`ON DELETE CASCADE`) with attachments, sources, model info, and image metadata |
| `image_generations` | Generated image metadata, prompts, provider/model, status, and local/URL storage references (`user_id` isolated) |
| `uploaded_files` | Uploaded file metadata (`original_filename`, `mime_type`, `file_size`, `storage_path`) scoped by `user_id` |
| `user_preferences` | Persistent theme, density, default model, default workspace, and speech preferences keyed by `user_id` |
| `email_delivery_logs` | Safe email delivery diagnostics (`status`, `failure_category`, `provider_message_id`, `retry_count`) |
| `app_records` | Unified indexed persistence for secondary tools (`knowledge_bases`, `knowledge_documents`, `knowledge_chunks`, `workflows`, `workflow_runs`, `connectors`, `research_sessions`, `artifacts`, `artifact_versions`, `feedback`, `usage_events`, `audit_logs`, `system_errors`, `generations`) |
