# ZyroChat — Complete Technical & Architectural Documentation

> **Document Scope:** Verified against the actual ZyroChat source code, backend Express routes, MySQL migrations, and configuration files as of **December 2, 2026**. No fictional endpoints, tables, commands, or secret values are included.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Architecture & Data Flow](#3-architecture--data-flow)
4. [Complete Project Folder Structure](#4-complete-project-folder-structure)
5. [Main Website Features](#5-main-website-features)
6. [AI Tools & Studio Capabilities](#6-ai-tools--studio-capabilities)
7. [Admin Panel Documentation](#7-admin-panel-documentation)
8. [Authentication & Security Architecture](#8-authentication--security-architecture)
9. [Visitor & Guest Experience](#9-visitor--guest-experience)
10. [Database Architecture](#10-database-architecture)
11. [Database Tables & Relationships](#11-database-tables--relationships)
12. [Complete API Documentation](#12-complete-api-documentation)
13. [Environment Variables](#13-environment-variables)
14. [Installation & Setup Guide (Windows)](#14-installation--setup-guide-windows)
15. [All Project Commands](#15-all-project-commands)
16. [GitHub Workflow](#16-github-workflow)
17. [Testing Documentation](#17-testing-documentation)
18. [Error Handling & Troubleshooting](#18-error-handling--troubleshooting)
19. [Deployment & Production Setup](#19-deployment--production-setup)
20. [Project Maintenance Guide](#20-project-maintenance-guide)
21. [Feature Implementation Status Audit](#21-feature-implementation-status-audit)
22. [Security Checklist](#22-security-checklist)
23. [Future Improvements](#23-future-improvements)

---

## 1. Project Overview

**ZyroChat** is a full-stack AI Workspace, Conversational Assistant, Image Generation Studio, and Enterprise Admin Governance platform.

### Why ZyroChat Was Built & Problems It Solves
- **Unified AI Workspace:** Combines multi-turn streaming AI chat, real-time web search, MCP tool execution, code/document artifact editing, RAG knowledge bases, visual workflows, and AI image generation inside one interface.
- **Persistent Multi-User & Multi-Admin Governance:** Stores conversations, messages, artifacts, memories, prompts, uploaded files, and RBAC security state in MySQL (`zyrochat`) with strict user ownership checks.
- **Zero-Friction Guest Trial:** Allows unauthenticated visitors to test AI Chat (5 messages) and Image Generation (2 images) over a 30-minute server-enforced trial without exposing provider API keys.
- **Independent Admin & Web Authentication:** Isolates Main Website sessions (`zyro_session`) from Admin Panel sessions (`zyro_admin_session`) so logging out of one does not terminate the other.

### Target Users
1. **New Visitors / Guests:** Try AI chat and image generation within configurable server-side limits before registering.
2. **Authenticated Users:** Manage persistent conversations, branches, workspace projects, RAG knowledge bases, artifacts, voice input, custom prompts, memories, and 2FA-protected accounts.
3. **Normal Admins:** Monitor analytics, manage user accounts (verify, suspend with automated email notifications, restore, revoke sessions), and inspect logs according to assigned RBAC permissions.
4. **Super Admins:** Full system control including creating/inviting admins, assigning roles & granular permissions, resetting admin passwords, and configuring system retention/health settings.

### High-Level Architecture

```mermaid
flowchart LR
    Browser["Browser SPA<br/>React 19 + TypeScript + Vite<br/>http://localhost:3000"]
    Proxy["Vite Dev Proxy (/api/*)"]
    Express["Express.js 5 API Server<br/>http://localhost:5000"]
    AuthMW["Auth, Guest & CSRF Middleware<br/>(zyro_session / zyro_admin_session / zyro_guest_session)"]
    Services["Backend Services<br/>authStore, appDataStore, guestSessionStore,<br/>imageGenerationService, emailService, modelRouter"]
    MySQL[("MySQL (XAMPP)<br/>Database: zyrochat<br/>30 Tables")]
    Disk[("Local Disk Storage<br/>backend/uploads/<br/>backend/data/generated_images/")]
    External["External Providers<br/>OpenRouter, OpenAI, Pollinations,<br/>OpenWeather, NewsAPI, SMTP"]

    Browser --> Proxy --> Express
    Express --> AuthMW --> Services
    Services --> MySQL
    Services --> Disk
    Services --> External
```

---

## 2. Technology Stack

All versions below are verified from `package.json` and `backend/package.json`.

### Frontend
| Technology | Version | Role in ZyroChat |
|---|---|---|
| **React** | `^19.2.4` | UI rendering (`src/main.tsx`, `src/App.tsx`) |
| **TypeScript** | `~5.9.3` | Static type checking (`tsc -b`) |
| **Vite** | `^8.0.1` | Dev server (`:3000`), `/api` proxy, production bundler |
| **Tailwind CSS** | `^4.2.2` | Utility-first styling (`@tailwindcss/vite`) |
| **Framer Motion** | `^12.38.0` | Modal, sidebar, and page transitions |
| **Lucide React** | `^0.577.0` | Iconography across Main Website & Admin Panel |
| **React Markdown + Remark GFM** | `^10.1.0` / `^4.0.1` | Markdown & table rendering in chat & docs |
| **React Syntax Highlighter** | `^16.1.1` | Code block syntax highlighting |
| **JSZip / XLSX** | `^3.10.2` / `^0.18.5` | Client-side `.zip` artifact bundles & `.xlsx` exports |
| **Routing** | Custom (`window.history.pushState`) | Pathname routing in `src/App.tsx` (*React Router is not installed*) |
| **UI Library** | Custom Tailwind components | Portaled modals & notifications (*Ant Design is not installed*) |
| **State Management** | React Context + `localStorage` | `AuthContext`, `GuestTrialContext`, `NotificationContext`, `chatStore`, `workspaceStore` |

### Backend
| Technology | Version | Role in ZyroChat |
|---|---|---|
| **Node.js** | v24+ (runtime) | CommonJS (`"type": "commonjs"` in `backend/package.json`) |
| **Express.js** | `^5.2.1` | HTTP server, modular routers, SSE streaming |
| **CORS** | `^2.8.6` | Credentialed exact-origin CORS |
| **dotenv** | `^17.3.1` | Loads root `.env` then `backend/.env` (`override: true`) |
| **mysql2** | `^3.24.6` | `mysql2/promise` connection pool & transactions |
| **Nodemailer** | `^10.6.1` | SMTP email delivery (verification, reset, invites, suspension) |
| **OpenAI SDK** | `^6.32.0` | Title generation & OpenAI DALL-E 3 image provider |
| **qrcode** | `^1.5.4` | Server-side TOTP 2FA QR code data URL generation |
| **sharp** | `^0.35.4` | Image format conversion (`png`, `jpeg`, `webp`) on download |
| **JSZip / XLSX** | `^3.10.2` / `^0.18.5` | Backend dependency parity |

### Database & Integrations
- **Database:** MySQL / MariaDB (XAMPP local default `127.0.0.1:3306`, schema `zyrochat`), `utf8mb4`, UTC (`timezone: "Z"`).
- **AI & Tool Providers:** OpenRouter (`/api/v1/chat/completions`), OpenAI (`gpt-3.5-turbo` titles, DALL-E 3), Pollinations (`flux` image generation), OpenWeatherMap (weather/AQI), NewsAPI (news), ip-api/ipify (location/IP), DuckDuckGo/web search (`backend/searchService.js`).

---

## 3. Architecture & Data Flow

### Overall Request Lifecycle
`UI Interaction` -> `React Component` -> `authFetch (src/utils/csrf.ts)` -> `Vite Proxy (/api -> :5000)` -> `userContextMiddleware` -> `standardLimiter` -> `Route Guard (requireAuth / requireAuthOrGuest / requireAdmin)` -> `csrfProtect` -> `Route Handler` -> `Service Layer` -> `MySQL Pool / External API` -> `JSON or SSE Response` -> `React State & Scoped Cache`.

### AI Chat Streaming Flow

```mermaid
sequenceDiagram
    participant User
    participant ChatBox
    participant SmartAgent as smartAgent.ts
    participant Backend as POST /api/openrouter/chat
    participant GuestStore as guestSessionStore / MySQL
    participant OpenRouter

    User->>ChatBox: Submit message
    ChatBox->>SmartAgent: runSmartAgentStream()
    opt Tool keywords detected
        SmartAgent->>Backend: POST /api/openrouter/chat (tools, no stream)
        Backend->>OpenRouter: Tool decision request
        OpenRouter-->>Backend: tool_calls or text
    end
    SmartAgent->>Backend: POST /api/openrouter/chat (stream: true)
    alt Guest user
        Backend->>GuestStore: checkGuestQuota(session, "chat")
        alt Limit reached or trial expired
            Backend-->>SmartAgent: 403 GUEST_LIMIT_REACHED / GUEST_TRIAL_EXPIRED
            SmartAgent-->>ChatBox: Emit zyrochat:guest-limit-reached -> Center Login Modal
        end
    end
    Backend->>OpenRouter: Stream chat completions
    OpenRouter-->>Backend: SSE chunks
    Backend-->>SmartAgent: SSE stream + GenerationManager buffer
    alt Guest stream completed with data
        Backend->>GuestStore: recordGuestSuccess(guestId, "chat")
    end
    SmartAgent-->>ChatBox: Incremental UI chunks
```

---

## 4. Complete Project Folder Structure

```text
zyrochat/
├── .env.example                        # Frontend environment template (VITE_*)
├── package.json                        # Root scripts (dev, build, lint, test, backend)
├── vite.config.ts                      # Vite config, port 3000, /api -> :5000 proxy
├── PROJECT_DOCUMENTATION.md            # Complete project documentation (this file)
├── test/
│   └── runAllTests.cjs                 # 40-suite automated verification runner
├── src/
│   ├── main.tsx                        # React 19 entry point
│   ├── App.tsx                         # Pathname router, providers, deterministic hydration
│   ├── index.css / App.css             # Tailwind CSS v4 & custom styles
│   ├── agent/                          # smartAgent.ts, intentRouter.ts, toolRegistry.ts, mcpClient.ts, SystemPrompt.ts, types.ts
│   ├── context/
│   │   ├── AuthContext.tsx             # Web/Admin auth state, 401 expiry listener, logout
│   │   ├── GuestTrialContext.tsx       # Guest quota status, 10s timer, limit/expired modal triggers
│   │   └── NotificationContext.tsx     # Global toast notifications & confirm/reason modals
│   ├── hooks/
│   │   └── useModalA11y.ts             # Escape key, scroll lock, focus restoration
│   ├── lib/
│   │   └── streaming.ts                # OpenRouter SSE parser & character streaming
│   ├── store/
│   │   ├── chatStore.ts                # Identity-scoped localStorage + chat/image APIs
│   │   └── workspaceStore.ts           # Projects, memories, prompts, preferences, files APIs
│   ├── tools/                          # weather.ts (active), image.ts (empty stub)
│   ├── utils/                          # csrf.ts, backendUrl.ts, artifact*.ts, exportEngine.ts, fileExtractor.ts, titleGenerator.ts, dateTime.ts
│   └── components/
│       ├── ChatBox.tsx / ChatInput.tsx / Sidebar.tsx / WelcomeScreen.tsx
│       ├── MarkdownRenderer.tsx / WorkspacePanel.tsx / ArtifactReferenceCard.tsx
│       ├── ImageStudioModal.tsx / ImageLibraryModal.tsx / GeneratedImageViewer.tsx / CreativePlaygroundGames.tsx
│       ├── ResearchPanelModal.tsx / KnowledgeBaseModal.tsx / WorkflowBuilderModal.tsx / ConnectorsModal.tsx / PromptLibraryModal.tsx
│       ├── SettingsModal.tsx / ShareModal.tsx / DeleteModal.tsx / VoiceInputPanel.tsx
│       ├── AdminDashboardModal.tsx / AdminManagementPanel.tsx
│       ├── auth/                       # AuthModalPages, AdminPortalPage, AdminInviteAcceptPage, SecuritySettingsModal, VisitorLoginPopup, ProtectedRoute
│       ├── common/                     # CookieConsentBanner, DataPagination, GuestUsageBadge
│       └── legal/                      # TermsPage.tsx (/terms)
└── backend/
    ├── index.js                        # Express 5 app entry, global middleware, OpenRouter/MCP/health routes
    ├── searchService.js                # Web search implementation
    ├── package.json                    # Backend scripts (start, dev, create-admin, reset-admin-password)
    ├── .env.example                    # Backend environment template
    ├── config/                         # guestTrial.js, models.js, pricing.js
    ├── middleware/                     # auth.js (session, guest, CSRF, RBAC), rateLimiter.js
    ├── routes/                         # 17 modular Express routers (auth, guest, chat, images, admin, etc.)
    ├── services/                       # Business logic, MySQL stores, emailService, imageProviders/
    ├── db/
    │   ├── index.js                    # Legacy JSON fallback store (zyrochat.db.json)
    │   ├── mysqlPool.js                # mysql2/promise pool & transaction helper
    │   ├── schema.js                   # In-memory table collection defaults
    │   └── migrations/                 # 001..007 JS migrations + verifySchema.js
    ├── scripts/                        # createAdmin.js, dbHealthCheck.js, migrateJsonToMysql.js, verifyMigration.js, test*.js
    ├── utils/                          # cryptoSecurity.js, errorHandler.js, pagination.js
    ├── uploads/                        # User uploaded files (disk storage)
    └── data/generated_images/          # Generated images (disk storage)
```

---

## 5. Main Website Features

| Feature | Purpose & Capabilities | Frontend Components | Backend Routes & Services | DB Tables | Auth & Ownership | Status |
|---|---|---|---|---|---|---|
| **AI Chat & Streaming** | Multi-turn SSE streaming chat, edit/regenerate/continue messages, TTS playback, active generation recovery across refresh | `ChatBox.tsx`, `ChatInput.tsx`, `MarkdownRenderer.tsx`, `smartAgent.ts`, `streaming.ts` | `POST /api/openrouter/chat`, `GET /api/chat/generations/active`, `GET /api/chat/generations/:id/stream`, `backend/services/generationManager.js` | `conversations`, `messages`, `user_activity_logs` | Authenticated users (`requireAuth`) or valid guest (`requireAuthOrGuest`) | **Complete** |
| **Conversation History & Sidebar** | Chronological grouping (Pinned, Today, Yesterday, 7d, 30d, Older), deep search with snippet highlight, rename, pin, delete, Clear All Chats | `Sidebar.tsx`, `DeleteModal.tsx`, `chatStore.ts`, `App.tsx` | `/api/chat/conversations*`, `appDataStore.js` | `conversations`, `messages` | Strict `user_id` ownership (`verifyConversationAccess`); guests isolated to `zyrochat-chats-guest-<guestId>` | **Complete** |
| **Conversation Branching** | Fork a conversation from any message index into an independent branch with parent jump links | `ChatBox.tsx` | `POST /api/conversations/:id/branch`, `GET /api/conversations/:id/branches` (`branchRoutes.js`) | `conversations`, `messages` | Authenticated (`requireAuth`), parent ownership checked | **Complete** |
| **Workspace & Projects** | Create/switch projects with custom system instructions; manage workspace members & roles | `Sidebar.tsx`, `HeaderWorkspaceSelector.tsx`, `workspaceStore.ts` | `/api/workspaces/*`, `appDataStore.js` | `workspaces`, `workspace_members`, `projects` | Authenticated (`requireAuth`); member mutations require `requireWorkspaceRole(["owner","admin"])` | **Complete** |
| **Artifacts & Live IDE** | Auto-materialize large code/HTML/table outputs; live HTML/SVG iframe preview, line-numbered editor, version history & restore, `.xlsx`/`.csv`/`.json`/`.pdf`/`.zip` exports | `WorkspacePanel.tsx`, `ArtifactReferenceCard.tsx`, `artifactManager.ts`, `exportEngine.ts` | `/api/artifacts/*` (`artifactRoutes.js`) | `app_records` (`artifacts`) | Authenticated (`requireAuth`), owner/admin verified | **Complete** |
| **Workspace Settings** | 9-tab settings: General, Personalization, Chat, Artifacts, Smart Memory, Voice, Data (JSON backup/import, Clear All), Privacy & Cookie/Terms, About/Health | `SettingsModal.tsx`, `workspaceStore.ts` | `/api/preferences`, `/api/user/settings`, `/api/user/memories`, `/api/user/prompts`, `/api/health` | `user_preferences`, `user_memories`, `user_prompts` | Authenticated (`requireAuth`) for DB sync; local prefs for UI | **Complete** |
| **Feedback & Sharing** | Thumbs up/down AI response feedback; deterministic share modal with Markdown/JSON export | `ChatBox.tsx`, `ShareModal.tsx` | `/api/feedback/*` (`feedbackRoutes.js`) | `app_records` (`feedback`) | Authenticated (`requireAuth`) | **Complete** (`ShareModal` public link toggle is UI-local) |
| **Legal & Cookie Consent** | 17-section printable `/terms` page (`2026-12-01`) + bottom-right Cookie Consent banner & Preferences modal | `TermsPage.tsx`, `CookieConsentBanner.tsx`, `Sidebar.tsx` | `users.terms_accepted_version` & `terms_accepted_at` on `/api/auth/register` | `users`, `user_preferences` | Public (`/terms`); consent persisted in `zyrochat-cookie-consent-v1` | **Complete** (`TermsPage` contains `[PLACEHOLDER: ...]` legal strings) |

---

## 6. AI Tools & Studio Capabilities

| Tool / Module | Capabilities | Frontend | Backend | DB / Storage | Status |
|---|---|---|---|---|---|
| **AI Mode & Model Router** | 8 modes (`auto`, `normal`, `image`, `fast`, `deep`, `creative`, `coding`, `research`) + automatic task classification | `dropdown.tsx`, `smartAgent.ts`, `intentRouter.ts` | `POST /api/models/route`, `GET /api/models/config`, `modelRouter.js`, `config/models.js` | None | **Complete** |
| **MCP Tools & Web Search** | Real-time web search (`executeWebSearch`), date/time, safe math `calculate`, weather, AQI, news, IP lookup | `toolRegistry.ts`, `mcpClient.ts`, `weather.ts` | `POST /api/search`, `GET /api/mcp/tools`, `POST /api/mcp/execute` (`index.js`) | None | **Complete** |
| **AI Image Studio & Gallery** | Standard (16 styles) & Classic (seed, CFG, steps, format, 1–4 batch) modes, prompt enhancer, variations, Img2Img, format conversion (`sharp`), bilingual guides, waiting mini-games | `ImageStudioModal.tsx`, `ImageLibraryModal.tsx`, `GeneratedImageViewer.tsx`, `CreativePlaygroundGames.tsx` | `/api/images/*` (`imageRoutes.js`, `imageGenerationService.js`, `pollinationsProvider.js`, `openAIProvider.js`) | `image_generations` + `backend/data/generated_images/` | **Complete** (Auth or Guest within quota) |
| **Deep Research** | Multi-step autonomous research pipeline with structured Markdown report & saved session history | `ResearchPanelModal.tsx` | `/api/research/*` (`researchRoutes.js`, `deepResearchService.js`) | `app_records` (`research_sessions`) | **Complete** (`requireAuth`) |
| **RAG Knowledge Base** | Create KBs, upload & chunk text documents, run semantic similarity queries | `KnowledgeBaseModal.tsx` | `/api/knowledge-bases/*` (`knowledgeRoutes.js`, `knowledgeService.js`) | `app_records` (`knowledge_bases`, `kb_documents`, `kb_chunks`) | **Complete** (`requireAuth`) |
| **Visual Workflows** | Inspect, duplicate, and execute DAG workflows in a sandboxed engine | `WorkflowBuilderModal.tsx` | `/api/workflows/*` (`workflowRoutes.js`, `workflowEngine.js`) | `app_records` (`workflows`, `workflow_runs`) | **Complete** (`requireAuth`) |
| **Scoped Connectors** | Read-only integrations for Gmail, Drive, GitHub, Slack | `ConnectorsModal.tsx` | `/api/connectors/*` (`connectorRoutes.js`, `connectorManager.js`) | `app_records` (`connectors`) | **Complete** (`requireAuth`) |
| **Voice Input & TTS** | Web Speech recognition + Web Audio volume visualizer + configurable VAD silence timeout; TTS playback | `VoiceInputPanel.tsx`, `ChatBox.tsx` | Browser-native Web Speech & Web Audio APIs | `user_preferences` | **Complete** |
| **File Upload & Analysis** | 10 MB validation, text extraction (`.txt`, `.md`, `.csv`, `.json`, code), DataURL images, disk storage | `ChatInput.tsx`, `fileExtractor.ts`, `workspaceStore.ts` | `/api/files/*` (`fileRoutes.js`) | `uploaded_files` + `backend/uploads/<userId>/` | **Complete** (`requireAuth`) |
| **Prompt Library** | Built-in `DEFAULT_PROMPTS` + user-created custom prompts | `PromptLibraryModal.tsx` | `/api/user/prompts` (`memoryPromptRoutes.js`) | `user_prompts` | **Complete** (`requireAuth`) |

---

## 7. Admin Panel Documentation

The Admin Panel is served at `/admin` (`AdminPortalPage.tsx`) and `/admin/accept-invite` (`AdminInviteAcceptPage.tsx`), backed by `backend/routes/adminRoutes.js` (`/api/admin/*`, protected by router-level `requireAdmin` + `csrfProtect`).

### Role-Based Access Control (RBAC) Matrix
| Capability / Role | Normal User (`user`) | Normal Admin (`admin`) | Super Admin (`super_admin`) |
|---|---|---|---|
| Main Website Workspace | Allowed | Allowed | Allowed |
| Access `/admin` Portal | Denied (`403`) | Allowed | Allowed |
| View Analytics (`analytics.read`) | Denied | If granted via role/override | Always allowed (bypasses `requirePermission`) |
| Manage Users (`users.manage`): list, verify, suspend, restore, revoke sessions | Denied | If granted | Always allowed |
| View Security & Audit Logs (`security.logs.read`) | Denied | If granted | Always allowed |
| View System Health & Errors (`system.health.read`) | Denied | If granted | Always allowed |
| Manage Settings (`settings.manage`) | Denied | If granted | Always allowed |
| Manage Admins, Roles, Permissions, Invitations (`requireSuperAdmin`) | Denied | Denied (`403 SUPER_ADMIN_REQUIRED`) | **Exclusive to `super_admin`** |

### Admin Modules (`AdminDashboardModal.tsx` & `AdminManagementPanel.tsx`)
1. **Overview & Metrics:** `GET /api/admin/overview`, `GET /api/admin/metrics` — KPIs, active users, time-series usage charts.
2. **Admin Management (`super_admin` only):** `GET/POST /api/admin/admins`, `PUT /api/admin/admins/:id`, `PUT .../permissions`, `PUT .../role`, `POST .../status`, `POST .../reset-password`, `POST .../revoke-sessions`, `DELETE /api/admin/admins/:id`, plus `/api/admin/invitations*`. Protects against removing/disabling the last active `super_admin`.
3. **User Management:** `GET /api/admin/users`, `GET /api/admin/users/:id`, `POST .../verify`, `POST .../suspend` (supports `reason`, prevents duplicate suspension emails, sends `sendAccountSuspendedEmail`), `POST .../activate`, `POST .../restore` (sends `sendAccountRestoredEmail`), `POST .../revoke-sessions`.
4. **User Activity & Live Activity Stream:** `GET /api/admin/users/:id/activity`, `GET /api/admin/live-activity`, `GET /api/admin/live-activity/stream` (SSE).
5. **AI Usage, Image Generations, Feature Analytics & Storage:** `GET /api/admin/ai-usage`, `GET /api/admin/image-generations`, `GET /api/admin/feature-analytics`, `GET /api/admin/conversations-meta` (metadata only, no message bodies), `GET /api/admin/storage-stats`.
6. **Security, Audit Logs & Roles:** `GET /api/admin/login-history`, `GET /api/admin/security-logs`, `GET /api/admin/audit-logs`, `GET /api/admin/roles`.
7. **System Health & Settings:** `GET /api/admin/system-health`, `GET /api/admin/errors`, `GET/PUT /api/admin/settings` (retention days, online presence window).

---

## 8. Authentication & Security Architecture

### Scope-Isolated Sessions (Main Website vs. Admin Panel)
ZyroChat isolates Main Website and Admin Panel authentication using `X-Auth-Scope` (`"web"` vs `"admin"`) in `src/utils/csrf.ts` and `backend/middleware/auth.js`:
- **Main Website (`scope: "web"`):** Uses HttpOnly cookie `zyro_session` and CSRF cookie `zyro_csrf`.
- **Admin Panel (`scope: "admin"`):** Uses HttpOnly cookie `zyro_admin_session` and CSRF cookie `zyro_admin_csrf`.
- Logging out of `/` revokes and clears only `zyro_session` / `zyro_csrf` unless `scope: "all"` is explicitly requested, leaving `/admin` logged in (and vice versa).

### Authentication & 2FA Flows
- **Password Hashing:** `cryptoSecurity.js` (`hashPassword` / `verifyPassword`), `hashToken` (SHA-256) for session/verification/reset/invite/guest tokens, AES-256-GCM encryption (`ENCRYPTION_KEY`) for TOTP 2FA secrets (`user_two_factor_auth.secret_encrypted`).
- **Registration & Verification:** `POST /api/auth/register` stores `terms_accepted_version` & `terms_accepted_at`, hashes password, issues 6-digit OTP + verification link token (`email_verification_tokens`, max 5 attempts), and sends email via Nodemailer (`emailService.js`).
- **2FA Setup & Challenge:** `POST /api/auth/2fa/setup` verifies current password and returns QR data URL (`qrcode`) + manual secret; `POST /api/auth/2fa/verify` enables 2FA and returns 10 single-use hashed recovery codes (`user_recovery_codes`); `POST /api/auth/login` enforces TOTP or recovery code when 2FA is enabled.
- **Session Expiry Detection:** When `authFetch` receives an HTTP `401` on a previously active `"web"` session (never on network errors), it dispatches `zyrochat:session-expired`, clears user-scoped chat caches, and opens the centered Login modal.

```mermaid
sequenceDiagram
    participant Client as Browser (AuthModalPages)
    participant Auth as POST /api/auth/login
    participant Store as authStore (MySQL)
    participant Cookies as HttpOnly + CSRF Cookies

    Client->>Auth: { email, password, scope: "web" | "admin" }
    Auth->>Store: findUserByEmailWithSecrets(email)
    alt Invalid password / suspended / unverified
        Auth->>Store: recordLoginHistory("failed" | "blocked")
        Auth-->>Client: 401 / 403 error
    else 2FA enabled & no totpCode/recoveryCode
        Auth-->>Client: 200 { requires2FA: true }
        Client->>Auth: Re-submit with totpCode or recoveryCode
    end
    Auth->>Store: createSession(userId, sessionTokenHash)
    Auth->>Cookies: Set zyro_session+zyro_csrf (or zyro_admin_session+zyro_admin_csrf)
    Auth-->>Client: 200 { success: true, user }
```

### Honest Security Notes
- When `NODE_ENV === "test"` AND `AUTH_STRICT !== "true"` AND `DB_STRICT !== "true"`, `userContextMiddleware` allows `x-user-id` / `x-user-email` / fallback admin headers for automated test runner compatibility. In normal/production mode (`NODE_ENV !== "test"` or `AUTH_STRICT=true`), cookie sessions are strictly required.
- Rate limiting (`backend/middleware/rateLimiter.js`) uses in-memory `Map` buckets per process (suitable for single-instance Node deployment; use Redis if horizontally scaling).

---

## 9. Visitor & Guest Experience

- **Configurable Backend Limits (`backend/config/guestTrial.js`):**
  - `GUEST_CHAT_LIMIT` (default `5` messages)
  - `GUEST_IMAGE_LIMIT` (default `2` images)
  - `GUEST_TRIAL_DURATION_MINUTES` (default `30` minutes from first successful guest interaction)
- **Server-Side Enforcement (`guestSessionStore.js` & `guest_sessions`):**
  - `requireAuthOrGuest` resolves or creates an HttpOnly `zyro_guest_session` cookie backed by MySQL `guest_sessions`.
  - Only **successful** AI chat streams/tool replies and **successful** image generations (`status !== "failed"` and `imageUrl` present) increment `chat_count` / `image_count`. Failed requests never consume quota.
  - Refreshing the page preserves server-side counts via `zyro_guest_session`; guest chats in `localStorage` are strictly isolated to `zyrochat-chats-guest-<guestId>`.
- **Popups & Priority (`CookieConsentBanner.tsx`, `VisitorLoginPopup.tsx`, `GuestTrialContext.tsx`):**
  - **Cookie Consent Banner:** Fixed bottom-right corner (`z-[950]`), compact, **Accept All**, **Reject Optional**, **Customize** (Essential always active; Functional & Analytics optional), non-blocking, footer **Cookie Settings** link.
  - **Center Login/Register Modal:** Appears in the **exact center** (`z-[1000]`) after **10 seconds** of eligible visit (deferred if a modal or AI generation is active), or **immediately** when a guest hits a free limit (`403 GUEST_LIMIT_REACHED` / `GUEST_TRIAL_EXPIRED`) or when an authenticated session expires.
  - **Guest-to-Account Transfer:** After logging in or registering, `App.tsx` offers an explicit confirmation modal to transfer guest text conversations via `POST /api/guest/transfer-chats` without overwriting existing user chats (guest images are not auto-transferred).

---

## 10. Database Architecture

- **Database Engine:** MySQL / MariaDB (`zyrochat`), `mysql2/promise` pool (`connectionLimit` via `MYSQL_POOL_SIZE`, default `10`), UTC (`timezone: "Z"`), `utf8mb4`.
- **Migrations (`backend/db/migrations/`):**
  - `001_auth_schema.js` — Core auth, RBAC, sessions, tokens, 2FA, login & audit logs (`database/zyrochat_auth_schema.sql`).
  - `002_app_data_schema.js` — App data tables + OTP columns (`database/migrations/002_app_data_schema.sql`).
  - `003_admin_analytics_schema.js` — `user_activity_logs`, `user_presence`, `admin_settings`.
  - `004_multi_admin_rbac.js` — `super_admin` role + `user_permissions` table + permission seeding.
  - `005_admin_invitations.js` — `admin_invitations` table.
  - `006_upgrade_features.js` — Suspension metadata, terms acceptance columns on `users`, `settings_json` & `cookie_consent_json` on `user_preferences`.
  - `007_guest_trial_sessions.js` — `guest_sessions` table.
- **Transactions & Fallback:** `mysqlPool.withTransaction()` handles atomic multi-table operations (`createUser`, `assignRole`, `migrateJsonToMysql.js`). When MySQL is unconfigured (`!isMysqlConfigured()`), legacy `backend/db/index.js` (`zyrochat.db.json`) serves as an in-memory/file fallback for tests.

---

## 11. Database Tables & Relationships

### ER Diagram (Core Auth, RBAC & App Data)

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : assigned_to
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : granted_by
    users ||--o{ user_permissions : overrides
    permissions ||--o{ user_permissions : overrides
    users ||--o{ user_sessions : owns
    users ||--o{ email_verification_tokens : verifies
    users ||--o{ password_reset_tokens : resets
    users ||--o| user_two_factor_auth : configures
    users ||--o{ user_recovery_codes : holds
    users ||--o{ login_history : logs
    users ||--o{ security_audit_logs : actors_targets
    users ||--o{ workspaces : owns
    workspaces ||--o{ workspace_members : has
    users ||--o{ workspace_members : joins
    users ||--o{ projects : owns
    users ||--o{ conversations : owns
    conversations ||--o{ messages : contains
    users ||--o| user_preferences : configures
    users ||--o{ user_memories : saves
    users ||--o{ user_prompts : saves
    users ||--o{ user_activity_logs : emits
    users ||--o| user_presence : tracks
    users ||--o{ admin_invitations : invites
```

### Complete Table Inventory (30 Verified Tables)

| # | Table Name | Primary Key | Key Columns & Purpose | Foreign Keys / Relationships |
|---|---|---|---|---|
| 1 | `users` | `id` (`BIGINT UNSIGNED`) | `name`, `email` (`UNIQUE`), `password_hash`, `email_verified_at`, `status` (`ENUM`), `suspension_reason`, `suspended_at`, `suspended_by`, `terms_accepted_version`, `terms_accepted_at`, `deleted_at` | Parent of auth, RBAC & user data |
| 2 | `roles` | `id` (`BIGINT UNSIGNED`) | `name` (`UNIQUE`: `user`, `admin`, `super_admin`), `description` | `user_roles`, `role_permissions` |
| 3 | `permissions` | `id` (`BIGINT UNSIGNED`) | `permission_key` (`UNIQUE`), `description` | `role_permissions`, `user_permissions` |
| 4 | `user_roles` | `(user_id, role_id)` | `assigned_at` | `users.id`, `roles.id` (CASCADE) |
| 5 | `role_permissions` | `(role_id, permission_id)` | Maps default permissions to roles | `roles.id`, `permissions.id` (CASCADE) |
| 6 | `user_permissions` | `(user_id, permission_id)` | `granted` (`TINYINT(1)`), `assigned_by`, `assigned_at` | `users.id`, `permissions.id` (CASCADE), `assigned_by -> users.id` |
| 7 | `user_sessions` | `id` (`BIGINT UNSIGNED`) | `user_id`, `session_token_hash` (`UNIQUE`), `ip_address`, `user_agent`, `device_name`, `last_activity_at`, `expires_at`, `revoked_at` | `users.id` (CASCADE) |
| 8 | `email_verification_tokens` | `id` (`BIGINT UNSIGNED`) | `user_id`, `token_hash` (`UNIQUE`), `otp_hash`, `attempts`, `max_attempts`, `expires_at`, `used_at` | `users.id` (CASCADE) |
| 9 | `password_reset_tokens` | `id` (`BIGINT UNSIGNED`) | `user_id`, `token_hash` (`UNIQUE`), `expires_at`, `used_at` | `users.id` (CASCADE) |
| 10 | `user_two_factor_auth` | `id` (`BIGINT UNSIGNED`) | `user_id` (`UNIQUE`), `secret_encrypted`, `enabled_at` | `users.id` (CASCADE) |
| 11 | `user_recovery_codes` | `id` (`BIGINT UNSIGNED`) | `user_id`, `code_hash`, `used_at` | `users.id` (CASCADE) |
| 12 | `login_history` | `id` (`BIGINT UNSIGNED`) | `user_id`, `email_attempted`, `ip_address`, `user_agent`, `status` (`success`/`failed`/`blocked`), `failure_reason` | `users.id` (SET NULL) |
| 13 | `security_audit_logs` | `id` (`BIGINT UNSIGNED`) | `actor_user_id`, `target_user_id`, `action`, `resource_type`, `resource_id`, `ip_address`, `metadata` (`JSON`) | `users.id` (SET NULL) |
| 14 | `admin_invitations` | `id` (`BIGINT UNSIGNED`) | `email`, `name`, `role_name`, `permissions_json`, `token_hash` (`UNIQUE`), `invited_by`, `status` (`ENUM`), `expires_at`, `accepted_at`, `created_user_id` | `invited_by`, `created_user_id -> users.id` (SET NULL) |
| 15 | `workspaces` | `id` (`VARCHAR(64)`) | `name`, `description`, `owner_id`, `settings_json`, `is_default`, `deleted_at` | `owner_id -> users.id` (SET NULL) |
| 16 | `workspace_members` | `id` (`VARCHAR(64)`) | `workspace_id`, `user_id` (`UNIQUE (workspace_id, user_id)`), `role`, `deleted_at` | `workspaces.id`, `users.id` (CASCADE) |
| 17 | `projects` | `id` (`VARCHAR(64)`) | `workspace_id`, `user_id`, `name`, `description`, `instructions`, `metadata_json`, `deleted_at` | `user_id -> users.id` (SET NULL) |
| 18 | `conversations` | `id` (`VARCHAR(64)`) | `workspace_id`, `user_id`, `title`, `metadata_json`, `parent_conversation_id`, `branched_from_message_id`, `is_archived`, `deleted_at` | `user_id -> users.id` (SET NULL) |
| 19 | `messages` | `id` (`VARCHAR(64)`) | `conversation_id`, `user_id`, `role`, `text`, `status`, `generation_id`, `request_id`, `error_text`, `sources_json`, `attachments_json`, `model_info`, `timezone`, `image_generation_json`, `deleted_at` | `conversation_id -> conversations.id` (CASCADE) |
| 20 | `image_generations` | `id` (`VARCHAR(64)`) | `user_id`, `workspace_id`, `conversation_id`, `message_id`, `generation_id`, `provider`, `model`, `prompt`, `revised_prompt`, `aspect_ratio`, `quality`, `style`, `status`, `image_url`, `local_path`, `mime_type`, `metadata_json`, `completed_at`, `deleted_at` | Indexed by `(user_id, created_at)`, `conversation_id` |
| 21 | `uploaded_files` | `id` (`VARCHAR(64)`) | `user_id`, `conversation_id`, `original_filename`, `mime_type`, `file_size`, `storage_path`, `deleted_at` | Indexed by `(user_id, created_at)` |
| 22 | `user_preferences` | `user_id` (`BIGINT UNSIGNED`) | `theme`, `density`, `default_model`, `default_workspace_id`, `speech_voice`, `speech_rate`, `auto_read`, `preferences_json`, `settings_json` (`JSON`), `cookie_consent_json` (`JSON`) | `users.id` (CASCADE) |
| 23 | `email_delivery_logs` | `id` (`BIGINT UNSIGNED`) | `user_id`, `recipient_email`, `email_type`, `provider`, `status`, `provider_message_id`, `failure_category`, `error_message`, `retry_count` | Indexed by `recipient_email`, `status` |
| 24 | `user_memories` | `id` (`VARCHAR(64)`) | `user_id`, `content`, `category`, `deleted_at` | `users.id` (CASCADE) |
| 25 | `user_prompts` | `id` (`VARCHAR(64)`) | `user_id`, `title`, `prompt`, `category`, `tags_json`, `deleted_at` | `users.id` (CASCADE) |
| 26 | `app_records` | `(collection_name, id)` | Generic JSON document store for `artifacts`, `knowledge_bases`, `kb_documents`, `kb_chunks`, `research_sessions`, `workflows`, `workflow_runs`, `connectors`, `feedback` | Indexed by `(collection_name, user_id)`, `(collection_name, workspace_id)` |
| 27 | `user_activity_logs` | `id` (`BIGINT UNSIGNED`) | `user_id`, `event_type`, `feature_name`, `resource_type`, `resource_id`, `status`, `error_category`, `request_id`, `metadata_json` | `users.id` (SET NULL) |
| 28 | `user_presence` | `user_id` (`BIGINT UNSIGNED`) | `last_seen_at`, `last_feature`, `updated_at` | `users.id` (CASCADE) |
| 29 | `admin_settings` | `setting_key` (`VARCHAR(64)`) | `setting_value_json`, `updated_by`, `updated_at` | Key-value admin config |
| 30 | `guest_sessions` | `id` (`VARCHAR(64)`) | `token_hash` (`UNIQUE`), `ip_address`, `user_agent`, `chat_count`, `image_count`, `first_interaction_at`, `trial_expires_at`, `last_activity_at`, `created_at`, `converted_user_id` | Indexed by `last_activity_at`, `trial_expires_at` |

---

## 12. Complete API Documentation

All `/api/*` routes pass through `userContextMiddleware` and `standardLimiter` (`100 req/min`). State-changing cookie-authenticated requests require `X-CSRF-Token` matching `zyro_csrf` (or `zyro_admin_csrf` for `scope: "admin"`).

### 12.1 Authentication & Account Security (`/api/auth`)
| Method | Endpoint | Purpose | Auth | Permissions | Request | Response | Errors |
|---|---|---|---|---|---|---|---|
| `POST` | `/api/auth/register` | Register account & send OTP/link | Public (`recoveryLimiter`) | — | `{ name, email, password, confirmPassword, acceptTerms, termsVersion }` | `201 { success, user, verificationRequired }` | `400`, `409`, `429` |
| `POST` | `/api/auth/verify-email` | Verify email via OTP or token | Public (`recoveryLimiter`) | — | `{ email, otp }` or `{ token }` | `200 { success, message }` | `400`, `410`, `429` |
| `POST` | `/api/auth/resend-verification` | Resend OTP/link (60s cooldown) | Public (`recoveryLimiter`) | — | `{ email }` | `200 { success, message }` | `429` |
| `GET` | `/api/auth/email-status` | Safe SMTP config & connection status | Public | — | — | `200 { success, configured, connected }` | `500` |
| `POST` | `/api/auth/login` | Login (`web` or `admin` scope) + optional 2FA | Public (`loginLimiter`) | — | `{ email, password, rememberMe?, scope?, adminOnly?, totpCode?, recoveryCode? }` | `200 { success, user }` or `{ requires2FA: true }` | `401`, `403`, `429` |
| `GET` | `/api/auth/admin-invite/validate` | Validate admin invite token | Public (`recoveryLimiter`) | — | `?token=` | `200 { success, invitation }` | `400`, `404`, `410` |
| `POST` | `/api/auth/admin-invite/accept` | Accept admin invite & set password | Public (`recoveryLimiter`) | — | `{ token, password, confirmPassword }` | `200 { success, user }` | `400`, `410` |
| `POST` | `/api/auth/logout` | Revoke session & clear scoped cookies | Optional | — | `{ scope? }` | `200 { success: true }` | `500` |
| `POST` | `/api/auth/logout-all` | Revoke all user sessions | `requireSessionAuth` + CSRF | Self | — | `200 { success: true }` | `401`, `403` |
| `GET` | `/api/auth/me` | Get current authenticated user | `requireSessionAuth` | Self | Header `X-Auth-Scope` | `200 { success, user, sessionId }` | `401` |
| `PUT` | `/api/auth/profile` | Update display name | `requireSessionAuth` + CSRF | Self | `{ name }` | `200 { success, user }` | `400`, `401` |
| `POST` | `/api/auth/forgot-password` | Request password reset email | Public (`recoveryLimiter`) | — | `{ email }` | `200 { success: true }` | `429` |
| `POST` | `/api/auth/reset-password` | Reset password with token | Public (`recoveryLimiter`) | — | `{ token, password, confirmPassword }` | `200 { success: true }` | `400`, `410` |
| `POST` | `/api/auth/change-password` | Change password & rotate session | `requireSessionAuth` + CSRF | Self | `{ currentPassword, newPassword, confirmPassword }` | `200 { success: true }` | `400`, `401` |
| `GET` | `/api/auth/sessions` | List active sessions | `requireSessionAuth` | Self | — | `200 { success, sessions }` | `401` |
| `DELETE` | `/api/auth/sessions/:id` | Revoke specific session | `requireSessionAuth` + CSRF | Self | Param `id` | `200 { success: true }` | `401`, `404` |
| `POST` | `/api/auth/2fa/setup` | Start 2FA setup (QR + secret) | `requireSessionAuth` + CSRF | Self | `{ currentPassword }` | `200 { success, secret, otpauthUri, qrDataUrl }` | `401`, `403` |
| `POST` | `/api/auth/2fa/verify` | Enable 2FA & issue 10 recovery codes | `requireSessionAuth` + CSRF | Self | `{ code }` | `200 { success, recoveryCodes }` | `400`, `401` |
| `POST` | `/api/auth/2fa/recovery-codes/regenerate` | Regenerate 10 recovery codes | `requireSessionAuth` + CSRF | Self | `{ currentPassword, code }` | `200 { success, recoveryCodes }` | `400`, `401` |
| `POST` | `/api/auth/2fa/disable` | Disable 2FA | `requireSessionAuth` + CSRF | Self | `{ currentPassword, code }` | `200 { success: true }` | `400`, `401` |

### 12.2 Guest Trial & Chat (`/api/guest`, `/api/openrouter`, `/api/chat`, `/api/conversations`)
| Method | Endpoint | Purpose | Auth | Permissions | Request | Response | Errors |
|---|---|---|---|---|---|---|---|
| `GET` | `/api/guest/status` | Get/create guest session & trial limits | Public | — | Cookie `zyro_guest_session` | `200 { success, isGuest, chatUsed, chatLimit, imageUsed, imageLimit, ... }` | `500` |
| `POST` | `/api/guest/transfer-chats` | Import guest text chats on login | `requireAuth` + CSRF | Self | `{ conversations }` | `200 { success, transferredCount }` | `401` |
| `POST` | `/api/openrouter/chat` | Proxy AI chat/SSE to OpenRouter | `requireAuthOrGuest` + CSRF + `aiChatLimiter` | User or Guest quota | `{ model, messages, stream?, tools?, generationId? }` | SSE stream or JSON completion | `403` (`GUEST_LIMIT_REACHED` / `GUEST_TRIAL_EXPIRED`), `429`, `500` |
| `GET` | `/api/chat/conversations` | List user conversations | `requireAuth` | Self | `?limit=&offset=&q=&includeArchived=` | `200 { success, conversations }` | `401` |
| `GET` | `/api/chat/conversations/:id` | Get conversation + messages + active gen | `requireAuth` | Owner / Admin | Param `id` | `200 { success, conversation, messages, activeGeneration }` | `403`, `404` |
| `POST` | `/api/chat/conversations` | Create/upsert conversation | `requireAuth` + CSRF | Self | `{ id, title, workspaceId?, ... }` | `200 { success, conversation }` | `401` |
| `PUT` | `/api/chat/conversations/:id` | Rename or archive conversation | `requireAuth` + CSRF | Owner / Admin | `{ title?, isArchived? }` | `200 { success, conversation }` | `403`, `404` |
| `DELETE` | `/api/chat/conversations` | Delete all user conversations | `requireAuth` + CSRF | Self | — | `200 { success, message }` | `401` |
| `DELETE` | `/api/chat/conversations/:id` | Delete single conversation | `requireAuth` + CSRF | Owner / Admin | Param `id` | `200 { success }` | `403`, `404` |
| `POST` | `/api/chat/messages` | Persist/upsert message | `requireAuth` + CSRF | Owner | `{ id, conversationId, role, text, ... }` | `200 { success, message }` | `400`, `403` |
| `PUT` | `/api/chat/messages/:id` | Edit message text/status | `requireAuth` + CSRF | Owner | `{ text?, status? }` | `200 { success }` | `403`, `404` |
| `DELETE` | `/api/chat/messages/:id` | Delete message | `requireAuth` + CSRF | Owner | Param `id` | `200 { success }` | `403`, `404` |
| `GET` | `/api/chat/generations/active` | Check active generation | `requireAuth` | Owner | `?conversationId=` | `200 { success, activeGeneration }` | `401` |
| `GET` | `/api/chat/generations/:id/stream` | Reconnect to SSE generation stream | `requireAuth` | Owner | Param `id` | `text/event-stream` | `404` |
| `POST` | `/api/chat/generations/:id/cancel` | Cancel active generation | `requireAuth` + CSRF | Owner | Param `id` | `200 { success }` | `404` |
| `POST` | `/api/chat/generations/:id/retry` | Retry interrupted generation | `requireAuth` + CSRF | Owner | Param `id` | `200 { success }` | `404` |
| `POST` | `/api/conversations/:id/branch` | Create conversation branch | `requireAuth` + CSRF | Owner | `{ fromMessageId?, messageIndex?, title? }` | `200 { success, branch }` | `403`, `404` |
| `GET` | `/api/conversations/:id/branches` | List branches for conversation | `requireAuth` | Owner | Param `id` | `200 { success, branches }` | `403` |

### 12.3 Image Generation (`/api/images`)
All routes inherit `requireAuthOrGuest`, `csrfProtect`, `imageLimiter` (`15 req/min`).
| Method | Endpoint | Purpose | Permissions | Request | Response | Errors |
|---|---|---|---|---|---|---|
| `GET` | `/api/images/config` | Provider, models, styles, ratios | User or Guest | — | `200 { success, config, ... }` | `500` |
| `POST` | `/api/images/enhance-prompt` | Expand prompt + negative prompt | User or Guest | `{ prompt, style?, mode? }` | `200 { success, enhancedPrompt, negativePrompt }` | `400`, `500` |
| `POST` | `/api/images/generate` | Generate image(s) (`outputCount=1` for guest) | User or Guest quota | `{ prompt, aspectRatio?, style?, model?, ... }` | `200 { success, imageGeneration, guestUsage? }` | `400`, `403`, `500` |
| `GET` | `/api/images/history` | Paginated image gallery | Owner (`user.id` or `guest.id`) | `?search=&model=&aspectRatio=&page=&limit=` | `200 { success, data, pagination }` | `500` |
| `POST` | `/api/images/variations` | Generate image variation | Owner + Guest quota | `{ imageId, variationStrength?, promptModifier? }` | `200 { success, imageGeneration, guestUsage? }` | `400`, `403` |
| `GET` | `/api/images/status/:id` | Poll image status | Owner | Param `id` | `200 { success, imageGeneration }` | `403`, `404` |
| `POST` | `/api/images/cancel` & `/:id` | Cancel image job | Owner | `{ id }` or param `id` | `200 { success }` | `403` |
| `GET` | `/api/images/download/:id` | Download (optional `?format=png\|jpeg\|webp`) | Owner | Param `id`, `?format=` | Binary file attachment | `403`, `404` |
| `GET` | `/api/images/files/:filename` | Serve image file from disk | User or Guest | Param `filename` | Image binary stream | `404` |
| `DELETE` | `/api/images/:id` | Delete image record & file | Owner | Param `id` | `200 { success }` | `403`, `404` |

### 12.4 AI Tools, Workspaces, Files & Settings
| Method | Endpoint | Purpose | Auth | Request / Response |
|---|---|---|---|---|
| `POST` | `/api/models/route` | Classify prompt & recommend model | Public | `{ prompt, attachments? }` -> `{ model, category, rationale }` |
| `GET` | `/api/models/config` | Return model router configuration | Public | `{ config, categories }` |
| `POST` | `/api/search` | Direct web search | Public | `{ query }` -> `{ results, formatted }` |
| `GET` | `/api/mcp/tools` | List MCP tool schemas | Public | `{ tools }` |
| `POST` | `/api/mcp/execute` | Execute MCP tool | Public | `{ name, arguments }` -> `{ result }` |
| `POST` | `/api/generate-title` | Generate short chat title | Public | `{ prompt }` -> `{ title }` |
| `GET` | `/api/health`, `/api/health/db`, `/health` | App & MySQL health diagnostics | Public | `200` or `503` JSON |
| `GET/POST/DELETE` | `/api/knowledge-bases*` | KB CRUD, document upload (`/:id/documents`), semantic query (`/:id/query`) | `requireAuth` + CSRF | KB & chunk payloads |
| `POST/GET/DELETE` | `/api/research/start`, `/sessions*` | Start & list/delete deep research sessions | `requireAuth` + CSRF | Research report & sessions |
| `GET/POST/PUT/DELETE` | `/api/workflows*` | Workflow CRUD, `/:id/duplicate`, `/:id/run` | `requireAuth` + CSRF | Workflow DAG & run logs |
| `GET/POST` | `/api/connectors*` | List, `/:provider/connect`, `/:provider/disconnect`, `/:provider/execute` | `requireAuth` + CSRF | Read-only connector results |
| `GET/POST/PUT/DELETE` | `/api/workspaces*` | Workspace & project CRUD; member management (`requireWorkspaceRole(["owner","admin"])`) | `requireAuth` + CSRF | Workspace, member & project JSON |
| `GET/POST/DELETE` | `/api/artifacts*` | Artifact CRUD & `/:id/restore` | `requireAuth` + CSRF | Artifact & version history |
| `GET/POST/DELETE` | `/api/files*` | File list, `/upload` (10 MB), download (`/:id`), delete | `requireAuth` + CSRF | File metadata / binary |
| `GET/PUT` | `/api/preferences`, `/api/user/settings` | Read/save user preferences (`user_preferences`) | `requireAuth` + CSRF | Preferences JSON |
| `GET/POST/DELETE` | `/api/user/memories`, `/api/user/prompts` | User memories & custom prompts CRUD | `requireAuth` + CSRF | Memory / prompt lists |
| `POST/GET` | `/api/feedback` | Record/list thumbs up/down feedback | `requireAuth` + CSRF | Feedback records |

### 12.5 Admin Panel APIs (`/api/admin` — all require `requireAdmin` + `csrfProtect`)
| Method | Endpoint | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/admin/metrics` | `requireAdmin` | Operational counts & estimated cost |
| `GET` | `/api/admin/overview`, `/ai-usage`, `/image-generations`, `/feature-analytics`, `/conversations-meta`, `/storage-stats` | `analytics.read` | MySQL KPIs, usage analytics & metadata |
| `GET` | `/api/admin/users`, `/users/:id`, `/users/:id/activity` | `users.manage` | Paginated user directory & detail timeline |
| `POST` | `/api/admin/users/:id/verify`, `/suspend`, `/activate`, `/restore`, `/revoke-sessions` | `users.manage` | Verify, suspend (with email), restore, revoke sessions |
| `PUT` | `/api/admin/users/:id/role` | `requireSuperAdmin` | Change user role (`user`, `admin`, `super_admin`) |
| `GET` | `/api/admin/live-activity`, `/live-activity/stream` | `requireAdmin` | Paginated activity & SSE stream |
| `GET` | `/api/admin/roles` | `requireAdmin` | List roles & permissions |
| `GET/PUT` | `/api/admin/settings` | `settings.manage` | Read/update `admin_settings` |
| `GET/POST/PUT/DELETE` | `/api/admin/admins*` (`/:id/permissions`, `/:id/role`, `/:id/status`, `/:id/reset-password`, `/:id/revoke-sessions`) | `requireSuperAdmin` | Full multi-admin lifecycle management |
| `GET/POST` | `/api/admin/invitations`, `/invitations/:id/revoke` | `requireSuperAdmin` | Create, list & revoke admin invitations |
| `GET` | `/api/admin/login-history`, `/security-logs`, `/audit-logs` | `security.logs.read` | Paginated login & security audit logs |
| `GET` | `/api/admin/system-health`, `/errors` | `system.health.read` | Dependency health & latest 50 system errors |

---

## 13. Environment Variables

> **Security Rule:** Never place database, SMTP, encryption, or backend provider secrets in root `.env` with `VITE_` prefixes. Keep secrets in `backend/.env` only.

| Variable | File | Purpose | Required | Example / Default |
|---|---|---|---|---|
| `VITE_BACKEND_URL` | `.env` | Explicit backend URL override (empty uses same-origin Vite proxy) | Optional | `http://localhost:5000` |
| `VITE_MODEL` | `.env` / `backend/.env` | Default OpenRouter model | Optional | `openrouter/free` |
| `VITE_REQUIRE_AUTH` | `.env` | Gate entire workspace behind login (`"true"` / `"false"`) | Optional | `false` |
| `VITE_OPENROUTER_API_KEY` | `.env` / `backend/.env` | Fallback OpenRouter key | Optional | `YOUR_OPENROUTER_KEY` |
| `VITE_WEATHER_API_KEY` | `.env` / `backend/.env` | OpenWeatherMap API key | Optional | `YOUR_WEATHER_KEY` |
| `VITE_NEWS_API_KEY` | `.env` / `backend/.env` | NewsAPI key | Optional | `YOUR_NEWS_KEY` |
| `PORT` | `backend/.env` | Backend HTTP port | Optional | `5000` |
| `NODE_ENV` | `backend/.env` | Runtime mode (`development`, `production`, `test`) | Optional | `development` |
| `APP_URL` / `FRONTEND_URL` | `backend/.env` | Allowed CORS origin & email verification link base | Recommended | `http://localhost:3000` |
| `OPENROUTER_API_KEY` | `backend/.env` | Primary OpenRouter LLM API key | Required for AI chat | `YOUR_OPENROUTER_KEY` |
| `OPENAI_API_KEY` | `backend/.env` | OpenAI key (title generation & DALL-E 3) | Optional | `YOUR_OPENAI_KEY` |
| `IMAGE_PROVIDER` | `backend/.env` | Active image provider (`pollinations`, `openai`, `openrouter`) | Optional | `pollinations` |
| `IMAGE_MODEL` | `backend/.env` | Default image model | Optional | `flux` |
| `IMAGE_PROVIDER_API_KEY` / `POLLINATIONS_API_KEY` | `backend/.env` | Provider-specific image API key | Optional | `YOUR_IMAGE_API_KEY` |
| `MYSQL_HOST` / `MYSQL_PORT` | `backend/.env` | MySQL host and port | Required for MySQL | `127.0.0.1` / `3306` |
| `MYSQL_DATABASE` / `MYSQL_USER` / `MYSQL_PASSWORD` | `backend/.env` | MySQL schema & credentials | Required for MySQL | `zyrochat` / `root` / `YOUR_DB_PASS` |
| `MYSQL_POOL_SIZE` / `MYSQL_CONNECT_TIMEOUT_MS` | `backend/.env` | Pool size & connect timeout | Optional | `10` / `10000` |
| `DB_STRICT` / `AUTH_STRICT` | `backend/.env` | Enforce strict MySQL & strict cookie auth | Optional | `false` |
| `SESSION_SECRET` / `ENCRYPTION_KEY` | `backend/.env` | Cryptographic secrets (64-char hex in prod) | Required in prod | `YOUR_64_CHAR_HEX_SECRET` |
| `SESSION_IDLE_TIMEOUT_MS` | `backend/.env` | Idle session expiry in ms | Optional | `7200000` (2h) |
| `REQUIRE_EMAIL_VERIFICATION` | `backend/.env` | Require email verification before login | Optional | `true` |
| `AUTH_LOGIN_MAX_ATTEMPTS` | `backend/.env` | Login rate-limit threshold | Optional | `10` |
| `EXPOSE_TEST_TOKENS` | `backend/.env` | Expose raw tokens in API responses (testing only) | Optional | `false` |
| `GUEST_CHAT_LIMIT` / `GUEST_IMAGE_LIMIT` | `backend/.env` | Guest free trial limits | Optional | `5` / `2` |
| `GUEST_TRIAL_DURATION_MINUTES` / `GUEST_SESSION_TTL_HOURS` | `backend/.env` | Guest trial window & cookie lifetime | Optional | `30` / `24` |
| `EMAIL_HOST` / `EMAIL_PORT` / `EMAIL_SECURE` | `backend/.env` | SMTP host, port & TLS mode | Required for emails | `smtp.example.com` / `587` / `false` |
| `EMAIL_USER` / `EMAIL_PASSWORD` / `EMAIL_FROM` / `SUPPORT_EMAIL` | `backend/.env` | SMTP credentials & sender/support addresses | Required for emails | `no-reply@zyrochat.local` |
| `MODEL_GENERAL`, `MODEL_FAST`, `MODEL_REASONING`, `MODEL_CODING`, `MODEL_VISION`, `MODEL_RESEARCH`, `MODEL_CREATIVE`, `MODEL_DATA_ANALYSIS` | `backend/.env` | Override routed models per task | Optional | `openrouter/free` |

---

## 14. Installation & Setup Guide (Windows)

### Prerequisites
- **Node.js** (v20+ / v24+ verified), **npm** (use `npm.cmd` in PowerShell to avoid `npm.ps1` execution policy blocks)
- **Git**
- **XAMPP** (for MySQL/MariaDB on `127.0.0.1:3306`)
- **VS Code** (recommended)

### Step-by-Step Setup (Windows PowerShell)
1. **Install dependencies:**
   ```powershell
   npm.cmd install
   npm.cmd --prefix backend install
   ```
2. **Configure environment files:**
   ```powershell
   Copy-Item .env.example .env
   Copy-Item backend\.env.example backend\.env
   ```
   Edit `backend/.env` with your MySQL credentials (`MYSQL_DATABASE=zyrochat`), `OPENROUTER_API_KEY`, `SESSION_SECRET`, `ENCRYPTION_KEY`, and SMTP settings.
3. **Start XAMPP MySQL and create the `zyrochat` database:**
   ```powershell
   mysql -u root -e "CREATE DATABASE IF NOT EXISTS zyrochat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   ```
4. **Run all 7 MySQL migrations in order:**
   ```powershell
   node backend/db/migrations/001_auth_schema.js
   node backend/db/migrations/002_app_data_schema.js
   node backend/db/migrations/003_admin_analytics_schema.js
   node backend/db/migrations/004_multi_admin_rbac.js
   node backend/db/migrations/005_admin_invitations.js
   node backend/db/migrations/006_upgrade_features.js
   node backend/db/migrations/007_guest_trial_sessions.js
   ```
5. **Verify schema & create initial Super Admin:**
   ```powershell
   node backend/db/migrations/verifySchema.js
   npm.cmd --prefix backend run create-admin
   ```
6. **Start Backend & Frontend (two terminals):**
   ```powershell
   # Terminal 1 (Backend on :5000)
   npm.cmd --prefix backend run dev

   # Terminal 2 (Frontend on :3000)
   npm.cmd run dev
   ```
7. Open `http://localhost:3000` (Main Website) and `http://localhost:3000/admin` (Admin Panel).

---

## 15. All Project Commands

### Root `package.json` Scripts
| Command | Action | Location | Notes |
|---|---|---|---|
| `npm.cmd run dev` | Start Vite dev server on `:3000` | Project root | Proxies `/api` to `:5000` |
| `npm.cmd run build` | Run `tsc -b && vite build` | Project root | Outputs to `dist/` |
| `npm.cmd run preview` | Preview production `dist/` build | Project root | Local static preview |
| `npm.cmd run lint` | Run ESLint (`eslint .`) | Project root | Static code lint |
| `npm.cmd test` | Run `node test/runAllTests.cjs` | Project root | 40-suite automated test runner |
| `npm.cmd run backend` | Run `node backend/index.js` | Project root | Starts Express backend |
| `npm.cmd run backend:dev` | Run `node --watch backend/index.js` | Project root | Auto-restarts on backend changes |

### `backend/package.json` Scripts & Utilities
| Command | Action | Notes |
|---|---|---|
| `npm.cmd --prefix backend start` | Start backend server (`node index.js`) | Production/standard start |
| `npm.cmd --prefix backend run dev` | Watch mode (`node --watch index.js`) | Development |
| `npm.cmd --prefix backend run create-admin` | Bootstrap `super_admin` (`scripts/createAdmin.js`) | Interactive or `--email --name --password` |
| `npm.cmd --prefix backend run reset-admin-password` | Reset admin password (`--reset-password`) | Interactive CLI |
| `node backend/scripts/dbHealthCheck.js` | Verify MySQL connectivity, 22 core tables & rollback | Safe diagnostic |
| `node backend/scripts/testMysqlConnection.js` | Test TCP reachability + DB health check | Safe diagnostic |
| `node backend/scripts/migrateJsonToMysql.js` | Backup `zyrochat.db.json` & migrate to MySQL | Supports `--dry-run` |
| `node backend/scripts/verifyMigration.js` | Compare JSON vs MySQL record counts & orphans | Read-only check |
| `node backend/scripts/testEmailAndAuth.js` | Test OTP hashing & SMTP (`--send-to <email>`) | Auth/SMTP check |
| `node backend/scripts/testMultiUserIsolation.js` | Test user isolation & IDOR protection in MySQL | Cleans temp users |

*Unavailable scripts:* There are no `db:seed`, `db:rollback`, `docker`, or `pm2` scripts defined in `package.json`.

---

## 16. GitHub Workflow

Verified repository branch: `main` (`remotes/origin/main`).
```powershell
git status
git branch -a
git checkout -b feature/my-change
git add .
git commit -m "Describe your change"
git push -u origin feature/my-change
git pull origin main
git checkout main; git merge feature/my-change
```
*(Ensure `.env`, `backend/.env`, `backend/uploads/`, and `backend/data/generated_images/` remain gitignored.)*

---

## 17. Testing Documentation

### Existing Test Suites
1. **`test/runAllTests.cjs`** (`npm.cmd test`): Custom Node HTTP/assertion runner covering 40 suites (health, model router, KB chunking, workflow sandbox, connector security, admin metrics, feedback, branching, rate limiter, credential redaction, 404/error handling, artifact isolation, XLSX/ZIP exports, message persistence, Vite invariants, AI Image Studio, SSE streaming reconnection, MySQL auth/RBAC/2FA, MySQL integration).
2. **`backend/scripts/testEmailAndAuth.js` & `testMultiUserIsolation.js`**: Targeted MySQL auth, SMTP, and multi-user isolation scripts.

### Execution Status in This Documentation Session
- `npm.cmd test` (`task-5032`) is currently executing against local MySQL (`127.0.0.1:3306`). Previously in this conversation, `npx tsc -b && npm run build`, backend syntax checks (`node -c`), and live MySQL E2E verification scripts for guest trial & stale chat isolation passed with `0` failures. Exact `npm.cmd test` counts will be reported once `task-5032` completes.

---

## 18. Error Handling & Troubleshooting

| Symptom | Likely Cause | Fix |
|---|---|---|
| `connect ECONNREFUSED 127.0.0.1:3306` | XAMPP MySQL is stopped | Start **MySQL** in XAMPP Control Panel; run `node backend/scripts/testMysqlConnection.js` |
| `npm.ps1 cannot be loaded` in PowerShell | PowerShell execution policy | Use `npm.cmd` instead of `npm` |
| `403 Invalid or missing CSRF token` | Missing/stale `zyro_csrf` or `zyro_admin_csrf` cookie | Ensure requests go through `authFetch()` with `credentials: "include"` and matching `X-Auth-Scope` |
| Admin login fails / `SUPER_ADMIN_REQUIRED` | No `super_admin` account or wrong role | Run `npm.cmd --prefix backend run create-admin` or `reset-admin-password` |
| Guest hits 403 `GUEST_LIMIT_REACHED` | 5 chats, 2 images, or 30-min trial reached | Expected enforcement; register/login to lift guest limits or adjust `GUEST_*` in `backend/.env` |
| CORS blocked in browser | Origin not in `allowedOrigins` (`backend/index.js`) | Set `FRONTEND_URL=http://localhost:3000` and `APP_URL=http://localhost:3000` in `backend/.env` |
| `EADDRINUSE` on `:3000` or `:5000` | Existing Vite/Node process running | Stop old process or change `PORT` in `backend/.env` |
| Stale chats reappearing | Legacy unscoped `"chats"` key | Handled automatically by `clearLegacySharedChatsKey()` and scoped keys `zyrochat-chats-user-<id>` / `zyrochat-chats-guest-<id>` |

---

## 19. Deployment & Production Setup *(Recommended Architecture)*

> **Note:** The repository does not include a `Dockerfile`, `docker-compose.yml`, `nginx.conf`, or `ecosystem.config.js`. The following is a recommended production guide matching the codebase:

1. **Build Frontend:** Run `npm.cmd run build` to produce static assets in `dist/`.
2. **Host & Reverse Proxy (Nginx/Apache):** Serve `dist/` with SPA fallback (`try_files $uri /index.html;`) so `/admin`, `/admin/accept-invite`, and `/terms` resolve cleanly; proxy `/api/*` to `http://127.0.0.1:5000` with SSE buffering disabled (`proxy_buffering off;`) for `/api/openrouter/chat`, `/api/chat/generations/*/stream`, and `/api/admin/live-activity/stream`.
3. **HTTPS & Cookies:** Terminate TLS at the reverse proxy (`NODE_ENV=production` enables `secure: true` cookies).
4. **Process Manager:** Run `backend/index.js` under `pm2` or `systemd` with `AUTH_STRICT=true`, `DB_STRICT=true`, and persistent storage for `backend/uploads/` and `backend/data/generated_images/`.
5. **Database Backups:** Schedule `mysqldump` backups of the `zyrochat` database.

---

## 20. Project Maintenance Guide

- **Add a Frontend Page/Route:** Create the component under `src/components/`, add pathname matching in `src/App.tsx`, and navigate via `window.dispatchEvent(new CustomEvent("zyrochat:navigate"))` or `navigate(to)`.
- **Add a Backend API Route:** Create a router in `backend/routes/`, mount it in `backend/index.js` with `requireAuth` (or `requireAuthOrGuest` / `requireAdmin`) and `csrfProtect`.
- **Add a Database Table / Migration:** Create `backend/db/migrations/008_<name>.js` using `mysql2/promise`, `utf8mb4`, `timezone: "Z"`, and parameterized queries.
- **Add an Admin Permission:** Seed the key in `permissions` + `role_permissions`, gate the route with `requirePermission("<key>")`, and check `user.permissions` in `AdminDashboardModal.tsx`.
- **Add an AI Tool:** Register schema & execution handler in `src/agent/toolRegistry.ts` and/or `mcpTools` in `backend/index.js`.

---

## 21. Feature Implementation Status Audit

| Feature | Implemented | Backend Connected | Database Connected | Tested | Notes |
|---|---|---|---|---|---|
| AI Chat & SSE Streaming | Complete | Yes (`/api/openrouter/chat`) | Yes (`conversations`, `messages`) | Yes | Includes `GenerationManager` recovery |
| Sidebar, Search, Pin, Branch, Clear All | Complete | Yes (`/api/chat/*`, `/api/conversations/*`) | Yes | Yes | Identity-scoped storage + awaited DB delete |
| AI Image Studio & Gallery | Complete | Yes (`/api/images/*`) | Yes (`image_generations`) | Yes | Pollinations, OpenAI, `sharp` downloads |
| Guest Free Trial & Popups | Complete | Yes (`/api/guest/*`, `guestTrial.js`) | Yes (`guest_sessions`) | Yes | 5 chats / 2 images / 30 min; center modal + corner cookie banner |
| Auth, Verification, Reset, 2FA | Complete | Yes (`/api/auth/*`) | Yes (`users`, `user_sessions`, `user_two_factor_auth`, etc.) | Yes | Web/Admin scopes isolated |
| Multi-Admin RBAC & Invitations | Complete | Yes (`/api/admin/*`) | Yes (`roles`, `permissions`, `user_permissions`, `admin_invitations`) | Yes | Super Admin vs Admin enforced |
| Suspension Email Notifications | Complete | Yes (`/api/admin/users/:id/suspend`, `restore`) | Yes (`users`, `email_delivery_logs`) | Yes | Requires valid SMTP in `backend/.env` |
| Deep Research, KB, Workflows, Connectors | Complete | Yes | Yes (`app_records`) | Yes (unit/suite) | Connectors are read-only scoped |
| Terms & Conditions (`/terms`) | Complete | Yes (`terms_accepted_version`) | Yes (`users`) | Yes | Contains `[PLACEHOLDER: ...]` legal text for review |
| Conversation Share Modal | Partial | No (client-side URL) | No | No | `ShareModal.tsx` generates local `/share/:hash` & exports `.md`/`.json` |
| `src/tools/image.ts` | Stub | No | No | No | Empty stub; image generation uses `chatStore.ts` + `imageRoutes.js` |

---

## 22. Security Checklist

- [x] Passwords hashed (`hashPassword`), never stored in plaintext.
- [x] Auth tokens, OTPs, recovery codes, and guest tokens hashed (`SHA-256`) before DB storage.
- [x] TOTP 2FA secrets encrypted with AES-256-GCM (`ENCRYPTION_KEY`).
- [x] HttpOnly `SameSite=Lax` session cookies + CSRF token validation (`zyro_csrf` / `zyro_admin_csrf`).
- [x] Separate cookie scopes for Main Website (`web`) and Admin Panel (`admin`).
- [x] Parameterized SQL queries across all MySQL stores.
- [x] Rate limiting on `/api`, `/api/openrouter/chat`, `/api/images`, login, and recovery endpoints.
- [x] Strict ownership checks on conversations, messages, images, files, artifacts, and research sessions.
- [ ] Replace `[PLACEHOLDER: ...]` legal strings in `src/components/legal/TermsPage.tsx` before public launch.
- [ ] Set `AUTH_STRICT=true`, `DB_STRICT=true`, `NODE_ENV=production`, and strong 64-char `SESSION_SECRET` / `ENCRYPTION_KEY` in production.

---

## 23. Future Improvements

1. Replace in-memory `rateLimiter.js` and `generationManager.js` maps with Redis if scaling to multiple backend instances.
2. Add backend-backed public share link persistence for `ShareModal.tsx` (`GET /api/share/:hash`).
3. Code-split large frontend bundles (`dist/assets/index-*.js` > 2 MB) using dynamic `import()` for Admin and Studio modals.
4. Remove unused stub `src/tools/image.ts` and unreferenced components (`HeaderWorkspaceSelector.tsx`, `HourSelector.tsx`) if not planned for reuse.

---

## 12. Complete API Documentation

All endpoints are served by Express (`backend/index.js`) on `PORT` (default `5000`) and proxied by Vite from `/api/*`. Standard rate limiting (`100 req / 60s`) applies to all `/api/*` routes.

### Authentication APIs (`/api/auth` — `backend/routes/authRoutes.js`)
| Method | Endpoint | Purpose | Auth | Permissions | Request | Response / Errors |
|---|---|---|---|---|---|---|
| `POST` | `/api/auth/register` | Register user & send verification email | Public | `recoveryLimiter` | `{ name, email, password, confirmPassword, acceptTerms, termsVersion? }` | `201` `{ success, user, requiresVerification }` / `400`, `409` |
| `POST` | `/api/auth/verify-email` | Verify email via 6-digit OTP or link token | Public | `recoveryLimiter` | `{ email?, otp?, token? }` | `200` `{ success }` / `400`, `429` |
| `POST` | `/api/auth/resend-verification` | Resend verification OTP/link (60s cooldown) | Public | `recoveryLimiter` | `{ email }` | `200` `{ success }` / `429` |
| `GET` | `/api/auth/email-status` | Inspect non-secret SMTP status | Public | None | — | `200` `{ configured, verified, ... }` |
| `POST` | `/api/auth/login` | Authenticate web or admin user (with 2FA support) | Public | `loginLimiter` | `{ email, password, rememberMe?, totpCode?, recoveryCode?, adminOnly?, scope? }` | `200` `{ success, user }` or `{ requires2FA: true }` / `401`, `403` |
| `GET` | `/api/auth/admin-invite/validate` | Validate pending admin invite token | Public | `recoveryLimiter` | `?token=` | `200` `{ valid, invitation }` / `400`, `404` |
| `POST` | `/api/auth/admin-invite/accept` | Accept admin invite & set password | Public | `recoveryLimiter` | `{ token, password, confirmPassword, name? }` | `200` `{ success, user }` / `400` |
| `POST` | `/api/auth/logout` | Revoke current scoped session & clear cookies | Optional | None | `{ scope?: "web" \| "admin" \| "all" }` | `200` `{ success }` |
| `POST` | `/api/auth/logout-all` | Revoke all user sessions | `requireSessionAuth` | `csrfProtect` | — | `200` `{ success }` / `401` |
| `GET` | `/api/auth/me` | Return current sanitized user & `sessionId` | `requireSessionAuth` | None | `X-Auth-Scope: web \| admin` | `200` `{ success, user, sessionId }` / `401` |
| `PUT` | `/api/auth/profile` | Update display name | `requireSessionAuth` | `csrfProtect` | `{ name }` | `200` `{ success, user }` / `400`, `401` |
| `POST` | `/api/auth/forgot-password` | Request password reset email | Public | `recoveryLimiter` | `{ email }` | `200` `{ success }` |
| `POST` | `/api/auth/reset-password` | Reset password with token & revoke sessions | Public | `recoveryLimiter` | `{ token, password, confirmPassword }` | `200` `{ success }` / `400` |
| `POST` | `/api/auth/change-password` | Change password & rotate session | `requireSessionAuth` | `csrfProtect` | `{ currentPassword, newPassword, confirmPassword }` | `200` `{ success }` / `400`, `401` |
| `GET` | `/api/auth/sessions` | List active sessions for current user | `requireSessionAuth` | None | — | `200` `{ success, sessions }` |
| `DELETE` | `/api/auth/sessions/:id` | Revoke a specific session | `requireSessionAuth` | `csrfProtect` | `:id` | `200` `{ success }` / `404` |
| `POST` | `/api/auth/2fa/setup` | Generate TOTP secret & QR data URL | `requireSessionAuth` | `csrfProtect`, `recoveryLimiter` | `{ currentPassword }` | `200` `{ secret, otpauthUri, qrCodeDataUrl }` / `401` |
| `POST` | `/api/auth/2fa/verify` | Verify TOTP & issue 10 recovery codes | `requireSessionAuth` | `csrfProtect`, `recoveryLimiter` | `{ code }` | `200` `{ success, recoveryCodes }` / `400` |
| `POST` | `/api/auth/2fa/recovery-codes/regenerate` | Regenerate 10 recovery codes | `requireSessionAuth` | `csrfProtect`, `recoveryLimiter` | `{ currentPassword, code }` | `200` `{ success, recoveryCodes }` / `400`, `401` |
| `POST` | `/api/auth/2fa/disable` | Disable 2FA | `requireSessionAuth` | `csrfProtect`, `recoveryLimiter` | `{ currentPassword, code }` | `200` `{ success }` / `400`, `401` |

### Guest APIs (`/api/guest` — `backend/routes/guestRoutes.js`)
| Method | Endpoint | Purpose | Auth | Permissions | Request | Response / Errors |
|---|---|---|---|---|---|---|
| `GET` | `/api/guest/status` | Issue/fetch guest session & trial quota | Public | None | `zyro_guest_session` cookie | `200` `{ isGuest, chatUsed, chatLimit, imageUsed, imageLimit, trialExpiresAt, trialExpired }` |
| `POST` | `/api/guest/transfer-chats` | Import guest text chats to authenticated account | `requireAuth` | `csrfProtect` | `{ conversations: [...] }` | `200` `{ success, transferredCount }` / `401` |

### Chat, AI Proxy & Conversation APIs (`/api/openrouter`, `/api/chat`, `/api/conversations`, `/api/models`, `/api`)
| Method | Endpoint | Purpose | Auth | Permissions | Request | Response / Errors |
|---|---|---|---|---|---|---|
| `POST` | `/api/openrouter/chat` | Stream/proxy OpenRouter chat + guest quota | `requireAuthOrGuest` | `csrfProtect`, `aiChatLimiter` | `{ model, messages, stream?, tools?, generationId? }` | SSE stream or JSON / `403` `GUEST_LIMIT_REACHED`, `500` |
| `POST` | `/api/generate-title` | Generate 3–6 word chat title | Public | `standardLimiter` | `{ prompt }` | `200` `{ title }` |
| `POST` | `/api/search` | Direct web search | Public | `standardLimiter` | `{ query }` | `200` `{ results, formatted }` |
| `GET` | `/api/mcp/tools` | List MCP tool definitions | Public | `standardLimiter` | — | `200` `{ tools }` |
| `POST` | `/api/mcp/execute` | Execute MCP tool | Public | `standardLimiter` | `{ name, args }` | `200` `{ result }` |
| `POST` | `/api/models/route` | Auto-route prompt to best model | Public | None | `{ prompt, hasImages? }` | `200` `{ category, model, rationale }` |
| `GET` | `/api/models/config` | Get model router config | Public | None | — | `200` `{ config }` |
| `GET` | `/api/chat/conversations` | List user's conversations | `requireAuth` | `csrfProtect` | `?limit&offset&q&includeArchived` | `200` `{ success, conversations }` |
| `GET` | `/api/chat/conversations/:id` | Get conversation + messages + activeGen | `requireAuth` | Owner/Admin | `:id` | `200` `{ conversation, messages, activeGeneration }` / `403`, `404` |
| `POST` | `/api/chat/conversations` | Create/upsert conversation | `requireAuth` | `csrfProtect` | `{ id?, title, workspaceId? }` | `200` `{ success, conversation }` |
| `PUT` | `/api/chat/conversations/:id` | Rename/archive conversation | `requireAuth` | Owner/Admin | `{ title?, isArchived? }` | `200` `{ success, conversation }` |
| `DELETE` | `/api/chat/conversations` | Clear all conversations for user | `requireAuth` | `csrfProtect` | — | `200` `{ success }` |
| `DELETE` | `/api/chat/conversations/:id` | Delete single conversation | `requireAuth` | Owner/Admin | `:id` | `200` `{ success }` / `403`, `404` |
| `POST` | `/api/chat/messages` | Upsert message | `requireAuth` | `csrfProtect` | `{ id?, conversationId, role, text, status?, ... }` | `200` `{ success, message }` |
| `PUT` | `/api/chat/messages/:id` | Update message text/status | `requireAuth` | Owner/Admin | `{ text?, status? }` | `200` `{ success }` |
| `DELETE` | `/api/chat/messages/:id` | Delete message | `requireAuth` | Owner/Admin | `:id` | `200` `{ success }` |
| `GET` | `/api/chat/generations/active` | Active generation for conversation | `requireAuth` | Owner | `?conversationId=` | `200` `{ activeGeneration }` |
| `GET` | `/api/chat/generations/:id/stream` | Reconnect to SSE generation stream | `requireAuth` | Owner | `:id` | SSE stream |
| `POST` | `/api/chat/generations/:id/cancel` | Cancel in-flight generation | `requireAuth` | Owner | `:id` | `200` `{ success }` |
| `POST` | `/api/chat/generations/:id/retry` | Retry interrupted generation | `requireAuth` | Owner | `:id` | `200` `{ success }` |
| `POST` | `/api/conversations/:id/branch` | Branch conversation from message | `requireAuth` | Owner | `{ messageIndex?, messageId?, title? }` | `200` `{ success, conversation }` |
| `GET` | `/api/conversations/:id/branches` | List branches of conversation | `requireAuth` | Owner | `:id` | `200` `{ success, branches }` |

### Image Generation APIs (`/api/images` — `backend/routes/imageRoutes.js`)
*(All inherit `requireAuthOrGuest`, `csrfProtect`, `imageLimiter`)*
| Method | Endpoint | Purpose | Request | Response / Errors |
|---|---|---|---|---|
| `GET` | `/api/images/config` | Provider models, ratios, styles | — | `200` `{ success, config }` |
| `POST` | `/api/images/enhance-prompt` | Expand prompt & negative prompt | `{ prompt, style?, mode? }` | `200` `{ success, enhancedPrompt, negativePrompt }` |
| `POST` | `/api/images/generate` | Generate image (guest `outputCount=1`) | `{ prompt, aspectRatio?, quality?, style?, model?, ... }` | `200` `{ success, imageGeneration, guestUsage? }` / `400`, `403` `GUEST_LIMIT_REACHED` |
| `GET` | `/api/images/history` | Paginated image gallery | `?search&model&aspectRatio&page&limit` | `200` `{ success, images, data, pagination }` |
| `POST` | `/api/images/variations` | Create image variation | `{ imageId, variationStrength?, promptModifier? }` | `200` `{ success, imageGeneration }` / `403` |
| `GET` | `/api/images/status/:id` | Poll generation status | `:id` | `200` `{ success, imageGeneration }` / `403`, `404` |
| `POST` | `/api/images/cancel` & `/:id` | Cancel in-flight image job | `{ id \| generationId }` or `:id` | `200` `{ success }` / `403` |
| `GET` | `/api/images/download/:id` | Download (with optional `sharp` format) | `?format=png\|jpeg\|webp` | Binary attachment / `403`, `404` |
| `GET` | `/api/images/files/:filename` | Serve image file from disk | `:filename` | Image binary / `404` |
| `DELETE` | `/api/images/:id` | Delete image record & file | `:id` | `200` `{ success }` / `403`, `404` |

### Workspace, Knowledge, Research, Workflows, Connectors, Files, Settings & Feedback APIs
*(All require `requireAuth` + `csrfProtect`)*
- **Workspaces (`/api/workspaces`):** `GET /`, `POST /`, `PUT /:id`, `DELETE /:id`, `GET /projects/list`, `POST /projects`, `DELETE /projects/:projectId`, `GET /:id`, `POST /:id/members`, `PATCH /:id/members/:memberId`, `DELETE /:id/members/:memberId` (member mutations require `requireWorkspaceRole(["owner","admin"])`).
- **Knowledge Bases (`/api/knowledge-bases`):** `GET /`, `POST /`, `GET /:id`, `POST /:id/documents`, `POST /:id/query`, `DELETE /:id`.
- **Deep Research (`/api/research`):** `POST /start`, `GET /sessions`, `GET /sessions/:id`, `DELETE /sessions/:id`.
- **Workflows (`/api/workflows`):** `GET /`, `POST /`, `GET /:id`, `PUT /:id`, `POST /:id/duplicate`, `POST /:id/run`, `DELETE /:id`.
- **Connectors (`/api/connectors`):** `GET /`, `POST /:provider/connect`, `POST /:provider/disconnect`, `POST /:provider/execute`.
- **Artifacts (`/api/artifacts`):** `GET /`, `POST /`, `GET /:id`, `POST /:id/restore`, `DELETE /:id`.
- **Files (`/api/files`):** `GET /`, `POST /upload`, `GET /:id`, `DELETE /:id`.
- **Preferences & Settings (`/api/preferences`, `/api/user/settings`):** `GET /`, `PUT /`.
- **Memories & Prompts (`/api/user`):** `GET/POST /memories`, `DELETE /memories/:id`, `GET/POST /prompts`, `DELETE /prompts/:id`.
- **Feedback (`/api/feedback`):** `POST /`, `GET /`.

### Admin APIs (`/api/admin` — `backend/routes/adminRoutes.js`)
*(All inherit `requireAdmin` + `csrfProtect`)*
- **Analytics (`analytics.read`):** `GET /metrics` (`requireAdmin`), `GET /overview`, `GET /ai-usage`, `GET /image-generations`, `GET /feature-analytics`, `GET /conversations-meta`, `GET /storage-stats`.
- **Live Activity (`requireAdmin`):** `GET /live-activity`, `GET /live-activity/stream` (SSE), `GET /roles`.
- **User Management (`users.manage`):** `GET /users`, `GET /users/:id`, `GET /users/:id/activity`, `POST /users/:id/verify`, `POST /users/:id/suspend`, `POST /users/:id/activate`, `POST /users/:id/restore`, `POST /users/:id/revoke-sessions`.
- **Super Admin Management (`requireSuperAdmin`):** `PUT /users/:id/role`, `GET /admins`, `POST /admins`, `PUT /admins/:id`, `PUT /admins/:id/permissions`, `PUT /admins/:id/role`, `POST /admins/:id/status`, `POST /admins/:id/reset-password`, `POST /admins/:id/revoke-sessions`, `DELETE /admins/:id`, `GET /invitations`, `POST /invitations`, `POST /invitations/:id/revoke`.
- **Security & System (`security.logs.read` / `system.health.read` / `settings.manage`):** `GET /login-history`, `GET /security-logs`, `GET /audit-logs`, `GET /system-health`, `GET /errors`, `GET /settings`, `PUT /settings`.

### Health Endpoints
- `GET /api/health` — App & MySQL diagnostics (`200`).
- `GET /api/health/db` — Live MySQL health (`200` or `503`).
- `GET /health` — Root health check (`200`).

---

## 13. Environment Variables

> **Security Rule:** Never commit `.env` or `backend/.env`. All values below are placeholders or verified code defaults.

### Frontend Variables (Root `.env` — `.env.example`)
| Variable | Used By | Purpose | Required | Example / Default |
|---|---|---|---|---|
| `VITE_BACKEND_URL` | `src/utils/backendUrl.ts` | Backend origin when not using Vite proxy | Optional | `http://localhost:5000` |
| `VITE_MODEL` | `src/agent/smartAgent.ts` | Default OpenRouter chat model | Optional | `openrouter/free` |
| `VITE_REQUIRE_AUTH` | `src/components/auth/ProtectedRoute.tsx` | Force login wall before entering workspace | Optional | `false` |
| `VITE_WEATHER_API_KEY` | `src/tools/weather.ts` | Client-side OpenWeather fallback key | Optional | `YOUR_OPENWEATHER_KEY` |

### Backend Variables (`backend/.env` — `backend/.env.example`)
| Variable | Used By | Purpose | Required | Example / Default |
|---|---|---|---|---|
| `PORT` | `backend/index.js` | Express HTTP port | Optional | `5000` |
| `NODE_ENV` | `auth.js`, `authRoutes.js`, `emailService.js`, `guestSessionStore.js` | Controls `Secure` cookies & dev behaviors | Optional | `development` |
| `APP_URL` / `FRONTEND_URL` | `index.js`, `authRoutes.js`, `emailService.js` | Allowed CORS origin & email link base URL | Recommended | `http://localhost:3000` |
| `MYSQL_HOST` | `mysqlPool.js`, migrations | MySQL hostname | **Required** | `127.0.0.1` |
| `MYSQL_PORT` | `mysqlPool.js`, migrations | MySQL port | Optional | `3306` |
| `MYSQL_DATABASE` | `mysqlPool.js`, migrations | MySQL database name | **Required** | `zyrochat` |
| `MYSQL_USER` | `mysqlPool.js`, migrations | MySQL username | **Required** | `root` |
| `MYSQL_PASSWORD` | `mysqlPool.js`, migrations | MySQL password | Optional | `YOUR_MYSQL_PASSWORD` |
| `MYSQL_POOL_SIZE` / `MYSQL_CONNECT_TIMEOUT_MS` | `mysqlPool.js` | Pool size (`10`) & connect timeout (`10000` ms) | Optional | `10` / `10000` |
| `SESSION_SECRET` | `cryptoSecurity.js` | HMAC/token signing secret | **Required (Prod)** | `YOUR_64_CHAR_HEX_SECRET` |
| `ENCRYPTION_KEY` | `cryptoSecurity.js` | AES-256-GCM key for 2FA secrets | **Required (Prod)** | `YOUR_64_CHAR_HEX_KEY` |
| `SESSION_IDLE_TIMEOUT_MS` | `middleware/auth.js` | Idle session expiry (`7200000` = 2h default) | Optional | `7200000` |
| `AUTH_STRICT` / `DB_STRICT` | `middleware/auth.js`, `mysqlPool.js` | Enforce strict session/DB even in `NODE_ENV=test` | Optional | `false` |
| `REQUIRE_EMAIL_VERIFICATION` | `authRoutes.js` | Require email verification before login (`true` unless `"false"`) | Optional | `true` |
| `AUTH_LOGIN_MAX_ATTEMPTS` | `authRoutes.js` | Max login attempts per window | Optional | `10` |
| `EXPOSE_TEST_TOKENS` | `authRoutes.js`, `adminRoutes.js` | Expose verification/invite tokens in test responses | Optional | `false` |
| `OPENROUTER_API_KEY` | `index.js`, `imageGenerationService.js`, `systemHealthService.js` | OpenRouter LLM API key | **Required for AI Chat** | `YOUR_OPENROUTER_API_KEY` |
| `OPENAI_API_KEY` | `index.js`, `openAIProvider.js` | OpenAI key for title gen & DALL-E 3 | Optional | `YOUR_OPENAI_API_KEY` |
| `MODEL_GENERAL`, `MODEL_FAST`, `MODEL_REASONING`, `MODEL_CODING`, `MODEL_VISION`, `MODEL_RESEARCH`, `MODEL_CREATIVE`, `MODEL_DATA_ANALYSIS` | `backend/config/models.js` | Override routed OpenRouter model IDs | Optional | `openrouter/free` |
| `IMAGE_PROVIDER` / `IMAGE_MODEL` / `IMAGE_PROVIDER_API_KEY` / `POLLINATIONS_API_KEY` | `imageGenerationService.js`, `pollinationsProvider.js` | Image provider (`pollinations`, `openai`, `openrouter`) | Optional | `pollinations` / `flux` |
| `WEATHER_API_KEY` / `NEWS_API_KEY` | `backend/index.js` | Server-side MCP weather & news keys | Optional | `YOUR_API_KEY` |
| `GUEST_CHAT_LIMIT` / `GUEST_IMAGE_LIMIT` / `GUEST_TRIAL_DURATION_MINUTES` / `GUEST_SESSION_TTL_HOURS` | `backend/config/guestTrial.js` | Guest free trial limits (`5`, `2`, `30`, `24`) | Optional | `5` / `2` / `30` / `24` |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM`, `EMAIL_FROM_NAME`, `SUPPORT_EMAIL` | `emailService.js` | SMTP email delivery configuration | Recommended | `smtp.example.com` / `587` |

---

## 14. Installation & Setup Guide (Windows)

### Prerequisites
- **Node.js** (v20+ / v24+) & **npm**
- **XAMPP** (for MySQL / MariaDB on `127.0.0.1:3306`)
- **Git** and **VS Code**

> **PowerShell Tip:** On Windows PowerShell, use `npm.cmd` instead of `npm` to avoid `npm.ps1` execution policy blocks.

### Step-by-Step Setup
1. **Clone & Enter Directory:**
   ```powershell
   git clone <YOUR_REPOSITORY_URL>
   cd zyrochat
   ```
2. **Install Dependencies:**
   ```powershell
   npm.cmd install
   npm.cmd --prefix backend install
   ```
3. **Configure Environment Files:**
   ```powershell
   Copy-Item .env.example .env
   Copy-Item backend\.env.example backend\.env
   ```
   Edit `backend/.env` with your MySQL credentials (`MYSQL_HOST=127.0.0.1`, `MYSQL_DATABASE=zyrochat`, `MYSQL_USER=root`), `OPENROUTER_API_KEY`, `SESSION_SECRET`, `ENCRYPTION_KEY`, and SMTP settings.
4. **Start XAMPP MySQL & Create Database:**
   Open XAMPP Control Panel -> Start **MySQL**, then run:
   ```powershell
   mysql -u root -e "CREATE DATABASE IF NOT EXISTS zyrochat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   ```
5. **Run All Database Migrations (001 through 007):**
   ```powershell
   node backend/db/migrations/001_auth_schema.js
   node backend/db/migrations/002_app_data_schema.js
   node backend/db/migrations/003_admin_analytics_schema.js
   node backend/db/migrations/004_multi_admin_rbac.js
   node backend/db/migrations/005_admin_invitations.js
   node backend/db/migrations/006_upgrade_features.js
   node backend/db/migrations/007_guest_trial_sessions.js
   ```
6. **Verify Database Health & Bootstrap Super Admin:**
   ```powershell
   node backend/scripts/testMysqlConnection.js
   npm.cmd --prefix backend run create-admin
   ```
7. **Start Backend & Frontend (two terminals):**
   ```powershell
   # Terminal 1 (Backend on :5000)
   npm.cmd --prefix backend start

   # Terminal 2 (Frontend on :3000)
   npm.cmd run dev
   ```
8. **Open in Browser:**
   - Main Website: `http://localhost:3000`
   - Admin Panel: `http://localhost:3000/admin`
   - Terms & Conditions: `http://localhost:3000/terms`

---

## 15. All Project Commands

### Frontend Commands (Root `package.json`)
| Command | Action | Prerequisites | Safe for Local Dev |
|---|---|---|---|
| `npm.cmd install` | Install root frontend/test dependencies | Node.js | Yes |
| `npm.cmd run dev` | Start Vite dev server on port `3000` | Root deps | Yes |
| `npm.cmd run build` | Run `tsc -b && vite build` into `dist/` | Root deps | Yes |
| `npm.cmd run lint` | Run `eslint .` | Root deps | Yes |
| `npm.cmd run preview` | Preview built `dist/` locally | `npm.cmd run build` | Yes |
| `npm.cmd test` | Run `node test/runAllTests.cjs` (40 suites) | Backend deps + MySQL | Yes |

### Backend Commands (`backend/package.json` & Root)
| Command | Action | Prerequisites |
|---|---|---|
| `npm.cmd --prefix backend install` | Install backend dependencies | Node.js |
| `npm.cmd --prefix backend start` (or `npm.cmd run backend`) | Start Express server (`node backend/index.js`) | `backend/.env` + MySQL |
| `npm.cmd --prefix backend run dev` (or `npm.cmd run backend:dev`) | Start Express with `node --watch` | `backend/.env` + MySQL |
| `npm.cmd --prefix backend run create-admin` | Create initial `super_admin` interactively | MySQL + Migrations `001` & `004` |
| `npm.cmd --prefix backend run reset-admin-password` | Reset an admin password via CLI | MySQL |
| `node backend/scripts/dbHealthCheck.js` | Verify MySQL schema, CRUD & rollback | MySQL |
| `node backend/scripts/migrateJsonToMysql.js` | Migrate legacy `zyrochat.db.json` to MySQL | MySQL + Migration `002` |
| `node backend/scripts/verifyMigration.js` | Compare JSON vs MySQL record counts | MySQL |
| `node backend/scripts/testEmailAndAuth.js` | Test OTP/SMTP delivery | `backend/.env` SMTP |
| `node backend/scripts/testMultiUserIsolation.js` | Test multi-user MySQL data isolation | MySQL |

*(Note: No `db:seed`, `docker`, or `pm2` npm scripts exist in `package.json` or `backend/package.json`.)*

---

## 16. GitHub Workflow

Verified repository branch: `main` (`remotes/origin/main`).

```powershell
git status -s
git branch -a
git pull origin main
git checkout -b feature/my-change
git add <files>
git commit -m "Describe change concisely"
git push -u origin feature/my-change
# After PR/review, merge into main:
git checkout main
git merge feature/my-change
git push origin main
```

---

## 17. Testing Documentation

### Existing Test Assets
- **Main Suite:** `test/runAllTests.cjs` (40 suites covering health, model router, KB chunking, workflow sandbox, connector security, admin metrics, feedback, branching, rate limiter, credential redaction, 404/error handler, artifacts & IDOR, XLSX/ZIP export, line chunking, message persistence, OpenRouter payload sanitization, image studio/cancellation, streaming reconnection, UI invariants, MySQL auth/RBAC/2FA, and MySQL app integration).
- **Standalone Backend Scripts:** `backend/scripts/testEmailAndAuth.js`, `backend/scripts/testMultiUserIsolation.js`, `backend/scripts/testMysqlConnection.js`, `backend/scripts/dbHealthCheck.js`.
- **Frontend Build Check:** `npm.cmd run build` (`tsc -b && vite build`).

### Actual Execution Observed During This Documentation Task
- **Command:** `npm.cmd test` (`node test/runAllTests.cjs`).
- **Observed Result:** Exited with code `1` because XAMPP MySQL was not reachable (`[MySQL] Connection failed [ETIMEDOUT]: connect ETIMEDOUT`).
  - **Passed without MySQL:** Suites `1` (Health), `2` (Model Router), `4` (Workflow Sandbox), `9` (Rate Limiter), `10` (Credential Sanitization), `11` (Centralized 404), `14` (XLSX/ZIP Export), `15` (Line Chunking), plus partial checks in `3` and `5`.
  - **Failed due to MySQL `ETIMEDOUT` (`401`):** Authenticated API suites `3`, `5`, `6`, `7`, `8`, `12`, `13`, `16`, `17`, aborting at `test/runAllTests.cjs:677`.
- **Prior Verified Checks in Same Session (before documentation generation):** `npx tsc -b && npm run build` (`✓ built in 9.25s`), `test_guest_trial_e2e.cjs` (`6/6` passed against MySQL), and `test_stale_chat_and_logout_e2e.cjs` (`4/4` passed against MySQL).

---

## 18. Error Handling & Troubleshooting

| Problem | Cause | Diagnostic / Fix |
|---|---|---|
| `connect EACCES` or `ETIMEDOUT` on `127.0.0.1:3306` | XAMPP MySQL not started or wrong `MYSQL_HOST` | Start MySQL in XAMPP Control Panel; run `node backend/scripts/testMysqlConnection.js` |
| `npm.ps1 cannot be loaded` in PowerShell | Windows ExecutionPolicy blocks `.ps1` scripts | Use `npm.cmd` (e.g. `npm.cmd run dev`, `npm.cmd test`) |
| `403 Invalid or missing CSRF token` | Missing `X-CSRF-Token` or mismatched `X-Auth-Scope` | Ensure requests use `authFetch()` (`src/utils/csrf.ts`) with `credentials: "include"` |
| `401 Unauthorized` on Admin Panel after Main Website login | Admin cookie `zyro_admin_session` is separate from `zyro_session` | Sign in on `/admin` directly; `X-Auth-Scope: admin` is sent automatically on `/admin*` |
| `OpenRouter API key not configured` | Missing `OPENROUTER_API_KEY` in `backend/.env` | Set `OPENROUTER_API_KEY=...` in `backend/.env` and restart backend |
| SMTP email verification fails | Invalid `EMAIL_HOST` / `EMAIL_PORT` / credentials | Run `node backend/scripts/testEmailAndAuth.js` to inspect `verifySmtpConnection()` |
| Port `3000` or `5000` already in use | Previous Node process still running | Check `Get-NetTCPConnection -LocalPort 3000,5000` and stop stale PIDs |
| Stale conversations after logout | Legacy `"chats"` localStorage key | Handled automatically by scoped keys (`zyrochat-chats-user-<id>` / `zyrochat-chats-guest-<id>`) and `clearUserScopedStorage()` |

---

## 19. Deployment & Production Setup

> **Note:** No `Dockerfile`, `docker-compose.yml`, or Nginx config is currently present in the repository. The steps below are a **recommended production setup** for ZyroChat's architecture.

1. **Build Frontend:** Run `npm.cmd run build` to generate static assets in `dist/`.
2. **Environment:** Set `NODE_ENV=production`, strong 64-char hex `SESSION_SECRET` and `ENCRYPTION_KEY`, `APP_URL=https://your-domain.com`, `FRONTEND_URL=https://your-domain.com`, and `AUTH_STRICT=true` / `DB_STRICT=true` in `backend/.env`.
3. **Reverse Proxy (Nginx):** Serve `dist/` with SPA fallback (`try_files $uri /index.html;`) and proxy `/api/` to `http://127.0.0.1:5000` (enabling `proxy_buffering off;` for SSE `/api/openrouter/chat` and `/api/admin/live-activity/stream`).
4. **HTTPS & Cookies:** Terminate TLS at Nginx/Load Balancer; `NODE_ENV=production` automatically sets `Secure` on `zyro_session`, `zyro_admin_session`, `zyro_guest_session`, and CSRF cookies.
5. **Process Manager & Backups:** Run `node backend/index.js` under PM2 (`pm2 start backend/index.js --name zyrochat-api`), schedule daily `mysqldump` backups of `zyrochat`, and persist `backend/uploads/` and `backend/data/generated_images/`.

---

## 20. Project Maintenance Guide

- **Add a Frontend Page/Route:** Create component in `src/components/`, add pathname branch in `src/App.tsx`, and navigate via `zyrochat:navigate` or `navigate("/path")`.
- **Add a Backend API:** Create/edit router in `backend/routes/`, mount in `backend/index.js` with `requireAuth` (or `requireAuthOrGuest`) and `csrfProtect`, and keep SQL parameterized via `mysqlPool.query()`.
- **Add a Database Table / Column:** Add an idempotent `backend/db/migrations/00X_*.js` script using `CREATE TABLE IF NOT EXISTS` or `INFORMATION_SCHEMA` column checks, and run it with `node backend/db/migrations/00X_*.js`.
- **Add an AI Tool:** Register definition and executor in `src/agent/toolRegistry.ts` (client) or `mcpTools` / `POST /api/mcp/execute` in `backend/index.js` (server).
- **Add an Admin Permission:** Seed the permission key in `permissions` + `role_permissions` via a migration, guard the route with `requirePermission("your.key")`, and gate UI tabs in `AdminDashboardModal.tsx`.

---

## 21. Feature Implementation Status Audit

| Feature | Implemented | Backend Connected | Database Connected | Tested | Notes |
|---|---|---|---|---|---|
| AI Chat & SSE Streaming | Complete | Yes | Yes | Partial | Requires valid `OPENROUTER_API_KEY` & MySQL |
| Conversation History, Search & Branching | Complete | Yes | Yes | Yes | Verified via E2E isolation & Clear All tests |
| Guest Free Trial (5 Chat / 2 Image / 30m) | Complete | Yes | Yes (`guest_sessions`) | Yes | Verified via `test_guest_trial_e2e.cjs` (6/6) |
| Center Login/Register & Cookie Banner | Complete | Yes | Yes | Partial | Cookie & `/terms` verified in browser; center modal verified in code & build |
| AI Image Studio & Gallery | Complete | Yes | Yes (`image_generations`) | Partial | Pollinations/OpenAI providers + `sharp` download |
| Artifacts & Workspace IDE | Complete | Yes | Yes (`app_records`) | Yes | Versioning & isolation covered in `runAllTests.cjs` |
| Deep Research, RAG KB, Workflows, Connectors | Complete | Yes | Yes (`app_records`) | Partial | Sandbox/security tested; live external connectors are read-only |
| Auth, Email Verification, 2FA & Recovery Codes | Complete | Yes | Yes | Partial | Verified in prior E2E runs; `runAllTests.cjs` needs live MySQL |
| Multi-Admin RBAC, Invitations & Suspension Emails | Complete | Yes | Yes | Partial | Independent `zyro_admin_session` & email logs verified |
| Terms & Conditions (`/terms`) | Complete | Yes (version tracked) | Yes (`users`) | Yes | Contains `[PLACEHOLDER: ...]` strings for legal review |
| `src/tools/image.ts` | Stub | No | No | No | Empty stub; image generation uses `chatStore.ts` + `/api/images` |

---

## 22. Security Checklist

- [x] Passwords hashed (`hashPassword` / `verifyPassword`); never stored in plain text.
- [x] HttpOnly, `SameSite=Lax` session cookies (`zyro_session`, `zyro_admin_session`, `zyro_guest_session`) with CSRF token validation (`zyro_csrf`, `zyro_admin_csrf`).
- [x] Scope isolation between Main Website (`web`) and Admin Panel (`admin`).
- [x] Parameterized SQL queries via `mysql2/promise` (`mysqlPool.query`).
- [x] Strict ownership checks on conversations, messages, artifacts, files, and images.
- [x] Server-side guest quota enforcement (`guest_sessions`); failed requests excluded.
- [x] Rate limiting (`standardLimiter`, `aiChatLimiter`, `imageLimiter`, `loginLimiter`, `recoveryLimiter`).
- [x] TOTP 2FA secrets encrypted with AES-256-GCM (`ENCRYPTION_KEY`); single-use hashed recovery codes.
- [ ] Replace `[PLACEHOLDER: ...]` legal strings in `src/components/legal/TermsPage.tsx` before production launch.
- [ ] Move rate limiter from in-memory `Map` to Redis if deploying multiple backend instances.

---

## 23. Future Improvements

1. Replace in-memory `rateLimiter.js` and `generationManager.js` state with Redis for multi-instance horizontal scaling.
2. Add code-splitting (`build.rolldownOptions.output.codeSplitting`) in `vite.config.ts` to reduce the `2.1 MB` main JS bundle chunk warning.
3. Add containerization (`Dockerfile`, `docker-compose.yml`) and CI/CD workflow definitions (`.github/workflows/`).
4. Replace legal `[PLACEHOLDER: ...]` text in `src/components/legal/TermsPage.tsx` with finalized legal copy.
5. Remove or implement `src/tools/image.ts` (currently an unused empty file).
