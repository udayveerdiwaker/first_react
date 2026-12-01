# ZyroChat JSON-to-MySQL Migration Guide

## 1. Storage Audit Findings

| Storage Location | Data Stored | Storage Mechanism | Target MySQL Table(s) | Migration Required |
| --- | --- | --- | --- | --- |
| `backend/data/zyrochat.db.json` (via `backend/db/index.js`) | Users, sessions, verification/reset tokens, 2FA, login history, audit logs, conversations, messages, image generations, workspaces, projects, knowledge bases, workflows, connectors, research sessions, artifacts, feedback | File-based JSON (`fs.readFileSync` / `fs.writeFileSync`) | Dedicated auth tables (`users`, `user_sessions`, `email_verification_tokens`, etc.) + `workspaces`, `workspace_members`, `projects`, `conversations`, `messages`, `image_generations`, `app_records` | **Yes** |
| `backend/services/imageGenerationService.js` & `backend/routes/imageRoutes.js` | Generated PNG/JPEG binary files on disk | Binary files on disk + metadata in `zyrochat.db.json` | Binary files remain on disk; metadata & `user_id` ownership in `image_generations` | **Yes (metadata)** |
| `src/store/chatStore.ts` | Client-side cache of conversations & composer drafts | Browser `localStorage` + `/api/chat/*` sync | `conversations` & `messages` via authenticated APIs (`authFetch`) | **Syncs to MySQL** |
| `src/store/workspaceStore.ts` & `SettingsModal.tsx` | Theme, density, default model, speech settings, projects/memories | Browser `localStorage` | `user_preferences`, `projects` (via `/api/preferences` & `/api/workspaces`) | **Syncs to MySQL** |
| `package.json`, `backend/package.json`, `tsconfig.json` | Build & dependency configuration | Static project JSON config | N/A (Keep as config) | **No** |

---

## 2. XAMPP MySQL Setup Steps

1. Start **Apache** and **MySQL** in the XAMPP Control Panel (default port `3306`).
2. Open **phpMyAdmin** (`http://localhost/phpmyadmin`) and verify your database exists (e.g., `zyrochat`).
3. Copy `backend/.env.example` to `backend/.env` and configure:
   ```env
   MYSQL_HOST=127.0.0.1
   MYSQL_PORT=3306
   MYSQL_DATABASE=zyrochat
   MYSQL_USER=root
   MYSQL_PASSWORD=your_xampp_mysql_password
   ```
4. Inspect the existing XAMPP schema safely (read-only):
   ```bash
   node backend/db/migrations/verifySchema.js
   ```
5. Apply the safe incremental application schema migration (adds `conversations`, `messages`, `workspaces`, `workspace_members`, `projects`, `image_generations`, `uploaded_files`, `user_preferences`, `email_delivery_logs`, `app_records`, and OTP columns on `email_verification_tokens` without dropping or modifying existing data):
   ```bash
   node backend/db/migrations/002_app_data_schema.js
   ```

---

## 3. Running the Safe JSON-to-MySQL Data Migration

1. Preview record counts without writing (`--dry-run`):
   ```bash
   node backend/scripts/migrateJsonToMysql.js --dry-run
   ```
2. Run the transactional migration (automatically creates a timestamped backup in `backend/data/backups/` and preserves the original `backend/data/zyrochat.db.json`):
   ```bash
   node backend/scripts/migrateJsonToMysql.js
   ```
3. The script is idempotent (`INSERT IGNORE`) and safe to re-run without creating duplicates or overwriting newer MySQL rows.

---

## 4. SQL Queries to Verify Migrated Records

Run these in phpMyAdmin or the `mysql` CLI:

```sql
SELECT COUNT(*) AS total_users FROM users;
SELECT COUNT(*) AS total_conversations FROM conversations WHERE deleted_at IS NULL;
SELECT COUNT(*) AS total_messages FROM messages WHERE deleted_at IS NULL;
SELECT COUNT(*) AS total_images FROM image_generations WHERE deleted_at IS NULL;
SELECT COUNT(*) AS total_workspaces FROM workspaces WHERE deleted_at IS NULL;
SELECT collection_name, COUNT(*) AS record_count
FROM app_records
WHERE deleted_at IS NULL
GROUP BY collection_name;
SELECT status, failure_category, COUNT(*) AS email_attempts
FROM email_delivery_logs
GROUP BY status, failure_category;
```

Once `MYSQL_HOST`, `MYSQL_DATABASE`, and `MYSQL_USER` are configured in `backend/.env` and the backend starts, `backend/db/index.js` hydrates from MySQL and stops writing to `backend/data/zyrochat.db.json`.
