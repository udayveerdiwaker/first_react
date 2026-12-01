# ZyroChat Complete Data Storage Audit

| Location | Data Stored | Original Mechanism | Target / Status |
| --- | --- | --- | --- |
| `backend/data/zyrochat.db.json` (via `backend/db/index.js`) | Users, sessions, tokens, 2FA, login history, audit logs, conversations, messages, image generations, workspaces, projects, knowledge bases, workflows, connectors, research sessions, artifacts, feedback, usage events, system errors | `fs.readFileSync` / `fs.writeFileSync` | **Migrated to MySQL** (`users`, auth tables, `conversations`, `messages`, `workspaces`, `projects`, `image_generations`, `app_records`). `saveSync()` is disabled when MySQL is active/strict. |
| `backend/services/imageGenerationService.js` & `backend/routes/imageRoutes.js` | Generated PNG/JPEG image files | Binary files on disk | **Permanent disk storage** for binary images; metadata & `user_id` ownership stored in MySQL `image_generations`. |
| `backend/routes/fileRoutes.js` | User uploaded files | Disk under `backend/uploads/<userId>/` | **Permanent disk storage** with metadata & `user_id` ownership enforced via MySQL `uploaded_files`. |
| `src/store/chatStore.ts` | Conversation list & composer draft | `localStorage` + `fetch` | **Synced to MySQL** via `authFetch` (`/api/chat/*`); `localStorage` kept only as offline/guest cache and temporary composer draft. |
| `src/store/workspaceStore.ts` & `src/components/SettingsModal.tsx` | Theme, density, default model, speech settings, projects | `localStorage` | **Synced to MySQL** via `authFetch` (`/api/user/settings` & `/api/workspaces/projects`). |
| `package.json`, `backend/package.json`, `tsconfig.json` | Dependencies & build configuration | Static JSON config | **Kept** (project configuration, not persistent user data). |
| `src/utils/artifactManager.ts` | Client artifact export/preview helper | `localStorage` / JSON export | Kept for client export/download; server artifacts persist via `/api/artifacts` -> MySQL `app_records`. |
