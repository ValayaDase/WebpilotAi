# WebPilot AI — Autonomous Multi-Site Web Task Agent

**WebPilot AI** is an autonomous, full-stack web task execution platform powered by **Google Gemini** (`@google/genai`), **Playwright MCP** (`@playwright/mcp`), **Model Context Protocol** (`@modelcontextprotocol/sdk`), **Express 5**, **MongoDB**, and **Next.js 16 (React 19)**.

Given a natural-language or voice instruction (English, Hindi, Marathi, or code-mixed speech), WebPilot AI understands the intent, creates a multi-step plan, spins up real browser sessions via Playwright MCP, streams a **live Chromium preview over WebSockets** with element highlights, intelligently compares options across sites or fills forms using a **user's saved Basic Profile & uploaded documents**, pauses on a **Human-in-the-Loop (HITL) centered modal** before final submissions, purchases, or missing inputs, and reads task progress aloud via built-in **AI Voice Narration**.

---

## Table of Contents

1. [Key Capabilities](#1-key-capabilities)
2. [Architecture & Execution Lifecycle](#2-architecture--execution-lifecycle)
3. [Tech Stack](#3-tech-stack)
4. [Prerequisites & Environment Variables](#4-prerequisites--environment-variables)
5. [Installation & Running Locally](#5-installation--running-locally)
6. [Docker Support (Backend)](#6-docker-support-backend)
7. [REST API & WebSocket Reference](#7-rest-api--websocket-reference)
8. [Data Models & Zod Structured Schemas](#8-data-models--zod-structured-schemas)
9. [Security, Safety Guardrails & Privacy](#9-security-safety-guardrails--privacy)
10. [Project Directory Structure](#10-project-directory-structure)
11. [Troubleshooting Guide](#11-troubleshooting-guide)

---

## 1. Key Capabilities

### Autonomous Planning, Execution & Multi-Site Research
- **Intent Understanding (`taskUnderstandingService.js`):** Classifies instructions (`search`, `research`, `comparison`, `product_comparison`, `application`, `form_filling`, `extraction`, `navigation`) and workflow modes (`general`, `multi_site_research`, `product_comparison`, `application_form`, `extraction`).
- **Dynamic Multi-Step Planning (`taskPlannerService.js`):** Generates 2–8 ordered execution steps (`navigate`, `search`, `inspect`, `extract`, `compare`, `fill_form`, `interact`, `summarize`) with explicit approval markers.
- **Observe -> Decide -> Act -> Verify Loop (`agentLoopService.js`):** Drives real Playwright browser sessions using `browser_navigate`, `browser_navigate_back`, `browser_click`, `browser_type`, `browser_fill_form`, `browser_press_key`, `browser_select_option`, `browser_file_upload`, `browser_wait_for`, `browser_tabs`, and parallel `batch_inspect_urls`.
- **Parallel Multi-URL Inspection (`parallelResearchService.js`):** Inspects up to 6 distinct public listing/product URLs concurrently using a shared headless Playwright pool with tracker/media blocking and Cloudflare/CAPTCHA challenge detection.

### User Accounts, Data Isolation & Saved Basic Profile
- **Auth & Per-User Isolation (`authService.js`, `authMiddleware.js`):** Registration (`scrypt` salted password hashing) and Login issuing HMAC-SHA256 JWTs (`7d` expiry). Every task, schedule, profile field, and uploaded document is isolated per `userId`.
- **General Saved Basic Profile (`SettingsPanel.tsx`):** Users can save core personal details (`fullName`, `email`, `phone`, `age`, `address`, `professionalLink`) once in **Settings**. When starting form/application tasks without a saved profile, the **Tasks** composer surfaces a non-blocking tip reminding them that saving Basic Details helps autofill forms automatically.
- **Per-Task Optional Inputs & Multi-Site Logins (`TaskInputCard.tsx`):** Supports per-task credential pairs (`testAccount` / `testAccounts`) for gated platforms and task-specific profile overrides without leaking secrets to Gemini.

### One-Shot Missing Info Modal & Document Uploads
- **Smart Form Detection & Anti-Misrouting Guard (`agentLoopService.js`):** Prevents job/internship application tasks from accidentally submitting generic "Contact Us" forms when a real application portal/form isn't open.
- **Centered HITL Approval & Missing-Details Popup (`DashboardShell.tsx`):** Automatically opens whenever an active task enters `pending_form_approval` or `awaiting_approval`:
  - **Missing Details & Documents Checklist (`provide_details`):** Collects all missing text fields AND required document files (`.pdf`, `.doc`, `.docx`, `.txt`, `.png`, `.jpg`, `.jpeg`, max 5 MB) in one batch. Uploaded documents are stored per-user under `backend/uploads/<userId>/` via `POST /api/auth/documents` and attached to browser forms using Playwright `browser_file_upload` (`{{DOC_PATH_<KEY>}}` placeholders).
  - **Option Selection (`select_option`):** Lets the user pick from discovered candidates (e.g., job postings or products) before proceeding.
  - **Form & Checkout Gate (`filledFieldsPreview`):** Displays populated field values and action summaries so the user must explicitly approve before final **Submit / Apply / Checkout / Pay**.

### Live Browser Preview & Real-Time Controls
- **WebSocket Frame Streaming (`/ws/preview` via `browserPreviewService.js`):** Captures real-time browser screenshots, sanitized active URLs, page titles, cursor/target highlight bounding boxes, and pause reasons—streamed directly to `LiveBrowserPreview.tsx`.
- **Mid-Run Controls:** Users can **Pause**, **Resume**, or **Stop** active browser executions in real time (`POST /api/tasks/:id/pause`, `resume`, `stop`), with an optional quiet background (headless) browser mode toggle in **Settings**.

### Voice Input, AI Voice Narration & Analytics UI
- **Multilingual Voice Input (`voiceService.js`):** Records or submits speech in **English**, **Hindi**, **Marathi**, or code-mixed variations (`Marathi-English`, `Hindi-English`) via `POST /api/tasks/voice/interpret`, preserving budgets, counts, and safety constraints while generating an editable English instruction.
- **AI Voice Narration (`voiceNarration.ts`):** Optional Settings toggle (`webpilot.aiVoiceEnabled`) using Web Speech Synthesis (`window.speechSynthesis`). Automatically sanitizes spoken text (`sanitizeSpeechText`) to strip URLs, task/job UUIDs, numeric IDs (6+ digits), cycle prefixes, and markdown noise while interrupting stale speech queues so step updates, approval prompts, and final summaries are announced cleanly.
- **Tactile Dashboard & Charts (`DashboardAnalytics.tsx`, `RecentTasks.tsx`, `SchedulesPanel.tsx`):** Warm cream/espresso UI (`#FAF4EC` / `#FDFBF8` / `#6B3E23`) with animated orbiting `WebPilotLogo`, 7-day task activity bar chart, status breakdown donut chart, dynamic comparison tables (`TaskResultBlocks.tsx`), real-time tiered polling (`1.35s` active / `7s` idle), notification center, and a `weekly` / `daily` / `hourly` scheduler with periodic pending-approval reminders.

---

## 2. Architecture & Execution Lifecycle

### High-Level System Architecture

```mermaid
flowchart TB
    User["User (Web UI + Mic + Speaker)"] --> NextUI["Next.js 16 Frontend (React 19, Tailwind v4)"]
    NextUI -->|"REST + Bearer JWT"| ExpressAPI["Express 5 Backend (:5000)"]
    NextUI -->|"WebSocket /ws/preview (Scoped Token)"| PreviewWS["browserPreviewService (CDP Frames + Highlights)"]

    ExpressAPI --> AuthCtrl["authController (/api/auth)"]
    ExpressAPI --> TaskCtrl["taskController (/api/tasks)"]
    ExpressAPI --> SchedCtrl["scheduleController (/api/schedules)"]

    TaskCtrl --> Orch["agentOrchestrator"]
    Orch --> Understand["taskUnderstandingService"]
    Orch --> Plan["taskPlannerService"]
    Orch --> Loop["agentLoopService (Observe -> Decide -> Act -> Verify)"]
    Orch --> Extract["dataExtractorService"]

    Understand --> Gemini["geminiService (@google/genai + Model Fallback)"]
    Plan --> Gemini
    Loop --> Gemini
    Extract --> Gemini

    Loop --> Approval["approvalService (HITL Risk Gate & Checklists)"]
    Loop --> MCP["playwrightMcpService (@playwright/mcp)"]
    Loop --> Parallel["parallelResearchService (Batch URL Worker Pool)"]

    MCP --> Chromium["Headless / Headed Chromium"]
    Chromium --> PreviewWS

    AuthCtrl --> DB[("MongoDB (User, Task, ScheduledJob) / In-Memory Fallback")]
    TaskCtrl --> DB
    SchedCtrl --> DB
    SchedCtrl --> SchedTick["schedulerService (60s Cron + 15m Reminders)"]
```

### Task & Human-in-the-Loop (HITL) State Flow

```mermaid
stateDiagram-v2
    [*] --> pending: POST /api/tasks
    pending --> planning: orchestrate / execute
    planning --> planned: Plan generated
    planned --> running: Start Agent Loop
    running --> paused: User clicks Pause
    paused --> running: User clicks Resume
    running --> pending_form_approval: Pre-submit review / select_option / provide_details
    running --> awaiting_approval: High-risk action (checkout, pay, submit, auth)
    pending_form_approval --> running: Approved + details/docs uploaded
    awaiting_approval --> running: User approves action
    pending_form_approval --> stopped: User rejects or clicks Stop
    awaiting_approval --> stopped: User rejects or clicks Stop
    running --> stopped: User clicks Stop
    running --> completed: Goal verified + Structured extraction
    running --> failed: Unrecoverable error / CAPTCHA block
```

### Form Automation & Missing Document Sequence

```mermaid
sequenceDiagram
    participant U as User (Browser Modal)
    participant FE as DashboardShell
    participant BE as Backend API & AgentLoop
    participant PW as Playwright Chromium

    U->>FE: Submit job/form task instruction
    FE->>BE: POST /api/tasks/:id/execute (JWT)
    BE->>PW: Navigate & inspect page fields
    alt Missing info or resume/document required
        BE-->>FE: status = pending_form_approval (missingFields checklist)
        FE-->>U: Open centered Approval/Missing Info Modal
        U->>FE: Fill missing fields & attach PDF/DOC resume
        FE->>BE: POST /api/auth/documents (Base64 upload -> uploads/<userId>/)
        FE->>BE: POST /api/tasks/:id/approval (approved: true, providedDetails)
        BE->>PW: Map {{DOC_PATH_*}} & execute browser_fill_form / browser_file_upload
    end
    PW-->>BE: Form populated, submit button detected
    BE-->>FE: status = awaiting_approval (filledFieldsPreview)
    FE-->>U: Review filled values in modal
    U->>FE: Confirm & Approve final submission
    FE->>BE: POST /api/tasks/:id/approval (approved: true)
    BE->>PW: Click Submit & extract confirmation
    BE-->>FE: status = completed + result summary
```

---

## 3. Tech Stack

| Layer | Technology | Version / Details |
| :--- | :--- | :--- |
| **Frontend Framework** | Next.js (App Router) + React | `next@16.4.6`, `react@19.3.0`, `react-dom@19.3.0` |
| **Styling & UI** | Tailwind CSS v4 + shadcn + Lucide | `tailwindcss@4.3.3`, `shadcn@^4.23.1`, `@base-ui/react`, `lucide-react@^1.82.0` |
| **Voice I/O (Frontend)** | Web Speech Synthesis + MediaRecorder | `window.speechSynthesis` TTS (`voiceNarration.ts`) + mic upload to Gemini |
| **Backend Runtime** | Node.js ESM + Express 5 | `express@^5.3.0`, `cors@^2.8.6`, `dotenv@^18.0.10` |
| **LLM & Tooling** | Google Gemini SDK | `@google/genai@^3.6.1` (auto fallback across Flash models) |
| **Browser Automation** | Playwright MCP + Playwright | `@playwright/mcp@^0.0.86`, `@modelcontextprotocol/sdk@^1.32.2` |
| **Live Preview Stream** | WebSocket (`ws`) + CDP Snapshots | `/ws/preview` upgrade endpoint on Express HTTP server |
| **Validation & Database** | Zod + Mongoose | `zod@^4.6.7`, `mongoose@^9.13.1` (with graceful in-memory store fallback) |

---

## 4. Prerequisites & Environment Variables

### Prerequisites
- **Node.js** `20+` (Docker image uses `node:22-bookworm-slim`) and **npm**
- **Google Gemini API Key** (`GEMINI_API_KEY`)
- **MongoDB** (local instance or MongoDB Atlas URI — optional for basic task execution since `db.js` falls back cleanly to in-memory storage, though **required** for persistent accounts, saved profiles, and automated `schedulerService.js` background ticks)
- **Chromium** (installed via Playwright for `@playwright/mcp`)

### Backend Environment (`backend/.env`)

> Create `backend/.env` manually in the `backend/` folder (no template `.env.example` ships in `backend/`).

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Yes** | — | Google Gemini API key used by planning, agent decisions, extraction, and voice interpretation. |
| `GEMINI_MODEL` | No | `gemini-3.1-flash-lite-preview` | Primary Gemini model (falls back automatically to `gemini-3-flash-preview`, `gemini-2.5-flash-lite`, `gemini-4-hydrogen`). |
| `PORT` | No | `5000` | HTTP + WebSocket port for Express server. |
| `FRONTEND_URL` | No | `http://localhost:3000` | Allowed CORS & WebSocket origin(s); supports comma-separated URLs via `origins.js`. |
| `MONGODB_URI` | Recommended | `""` (in-memory fallback) | MongoDB connection string (`15000ms` server selection timeout). |
| `AUTH_SECRET` | Recommended | Derived fallback | Secret used to sign HMAC-SHA256 JWT tokens (`7d` expiry). Set a strong random string in production. |

### Frontend Environment (`frontend/.env.local`)

Copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local`:

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | No | `http://localhost:5000` | Base URL for backend REST API and derived `ws://` / `wss://` preview connections. |

---

## 5. Installation & Running Locally

### 1. Backend Setup

```bash
cd backend
npm install
npx playwright install chromium
```

Create `backend/.env` with your keys:

```env
PORT=5000
FRONTEND_URL=http://localhost:3000
MONGODB_URI=mongodb://localhost:27017/webpilot-ai
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.1-flash-lite-preview
AUTH_SECRET=replace_with_a_long_random_secret
```

Start the backend:

```bash
# Development (auto-reload with nodemon)
npm run dev

# Production
npm start

# Verify JS syntax across backend/src
Get-ChildItem -Recurse -Filter *.js backend/src | ForEach-Object { node --check $_.FullName }
```

### 2. Frontend Setup

Open a second terminal:

```bash
cd frontend
npm install
```

Create `frontend/.env.local` (or copy `frontend/.env.example`):

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
```

Start the frontend:

```bash
# Development
npm run dev

# Type-check, Lint & Production Build
npx tsc --noEmit
npm run lint
npm run build
npm start
```

Open **`http://localhost:3000`** in your browser, create an account (or log in), configure your **Saved Basic Details** / **AI Voice Narration** in **Settings**, and launch tasks from the **Tasks** tab.

---

## 6. Docker Support (Backend)

[`backend/Dockerfile`](backend/Dockerfile) packages the Express server along with `@playwright/mcp`'s exact Chromium revision and Linux shared dependencies:

```bash
cd backend
docker build -t webpilot-backend .
docker run --rm -p 5000:5000 --env-file .env webpilot-backend
```

Key container details:
- Base image: `node:22-bookworm-slim`
- `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`
- Installs Chromium OS deps via `npx playwright install --with-deps chromium`
- Ensures `/app/uploads` exists and exposes port `5000`.

---

## 7. REST API & WebSocket Reference

Base URL: `http://localhost:5000`

### Health Endpoints (`/api/health`)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Returns `{ success: true, message: "WebPilot backend is running", status: "healthy" }`. |
| `GET` | `/api/health/ai` | Public | Sends a live prompt to Gemini to verify `GEMINI_API_KEY` & model availability. |

### Authentication, Profile & Documents (`/api/auth`)

| Method | Endpoint | Auth | Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | `{ name, email, password }` | Registers a new user (min 2-char name, valid email, 6+ char password) and returns JWT + user profile. |
| `POST` | `/api/auth/login` | Public | `{ email, password }` | Authenticates credentials with `scrypt` and returns JWT + user profile. |
| `GET` | `/api/auth/me` | Bearer | — | Returns the authenticated user's profile (`req.user`). |
| `PUT` | `/api/auth/profile` | Bearer | `{ fullName?, email?, phone?, address?, location?, age?, professionalLink?, portfolioOrResumeUrl?, experienceSummary? }` | Updates the user's Saved Basic Profile fields. |
| `POST` | `/api/auth/documents` | Bearer | `{ fileName, mimeType?, dataBase64, saveToProfile? }` | Uploads a Base64-encoded document (`.pdf`, `.doc`, `.docx`, `.txt`, `.png`, `.jpg`, `.jpeg`, max 5 MB) to `backend/uploads/<userId>/`. |

### Tasks, Execution, HITL Approval & Voice (`/api/tasks`)

> All `/api/tasks/*` endpoints require `Authorization: Bearer <token>` **except** `GET /api/tasks/:id/preview-snapshot`, which uses a short-lived scoped preview token (`?token=...`).

| Method | Endpoint | Body / Params | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | `{ instruction, preferences? }` | Creates a new `pending` task scoped to the logged-in user. |
| `GET` | `/api/tasks` | — | Lists all tasks owned by the current user (newest first). |
| `GET` | `/api/tasks/pending-approvals` | — | Lists current user's tasks in `pending_form_approval` or `awaiting_approval`. |
| `GET` | `/api/tasks/:id` | `:id` (`task_...`) | Returns full task state, plan, progress, cycles, extracted data, and masked logs. |
| `POST` | `/api/tasks/:id/orchestrate` | `:id` | Runs Task Understanding + Planning (`planning` -> `planned`). |
| `POST` | `/api/tasks/:id/execute` | `{ headless?: boolean }` | Plans (if needed) and runs the browser agent loop + structured extraction. |
| `POST` | `/api/tasks/:id/approval` | `{ approved: boolean, comment?, selectedOptionId?, providedDetails?, headless? }` | Submits option selection, missing profile details/documents, or final submit/checkout approval/rejection. |
| `POST` | `/api/tasks/:id/pause` | `:id` | Requests mid-run pause (`paused` state). |
| `POST` | `/api/tasks/:id/resume` | `{ headless?: boolean }` | Resumes a paused task (`running` state). |
| `POST` | `/api/tasks/:id/stop` | `:id` | Cancels an active or paused task cleanly (`stopped` state). |
| `POST` | `/api/tasks/:id/preview-token` | `:id` | Issues a scoped preview token (`?token=...`) for `/ws/preview` and snapshot polling. |
| `GET` | `/api/tasks/:id/preview-snapshot` | `?token=...` | Returns the latest captured preview screenshot & metadata for fallback polling. |
| `POST` | `/api/tasks/voice/interpret` | `{ transcriptText?, audioBase64?, mimeType? }` | Transcribes/interprets Marathi, Hindi, English, or code-mixed speech into editable English instructions. |

### Developer & Diagnostic Task Endpoints (`/api/tasks`, Bearer Auth)

| Method | Endpoint | Body | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks/understand` | `{ instruction, preferences? }` | Previews `TaskUnderstandingSchema` output without saving a task. |
| `POST` | `/api/tasks/plan` | `{ instruction, preferences? }` | Previews Understanding + `TaskPlanSchema` without saving a task. |
| `POST` | `/api/tasks/extract` | `{ instruction, url?, content?, preferences? }` | Extracts structured items validated against `ExtractedDataSchema`. |
| `POST` | `/api/tasks/test-tools` | `{ instruction }` | Tests Gemini function calling against `liveTools.js`. |
| `POST` | `/api/tasks/test-mcp` | `{ instruction }` | Spawns custom `liveWebMcpServer.js` over stdio and tests MCP tools. |
| `GET` | `/api/tasks/playwright-tools` | — | Lists tool definitions registered by `@playwright/mcp`. |
| `POST` | `/api/tasks/test-playwright` | `{ url?, headless? }` | Navigates to a URL via Playwright MCP and returns a snapshot preview. |
| `POST` | `/api/tasks/automate` | `{ instruction, headless? }` | Runs standalone `runBrowserAutomation` via Playwright MCP. |

### Scheduled Jobs (`/api/schedules`, Bearer Auth)

| Method | Endpoint | Body | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/schedules` | — | Lists all scheduled jobs belonging to the authenticated user. |
| `POST` | `/api/schedules` | `{ name, instruction, frequency, dayOfWeek?, timeOfDay?, headless?, preferences? }` | Creates a `weekly`, `daily`, or `hourly` job. |
| `PATCH` | `/api/schedules/:id` | `{ enabled?, headless?, ... }` | Enables/pauses a schedule or toggles headless mode. |
| `DELETE` | `/api/schedules/:id` | — | Deletes a scheduled job. |
| `POST` | `/api/schedules/:id/run-now` | `{ wait?: boolean }` | Triggers a scheduled job immediately (background execution by default). |

### Live Browser Preview WebSocket (`/ws/preview`)
- **Upgrade URL:** `ws://localhost:5000/ws/preview?taskId=<taskId>&token=<previewToken>`
- **Security:** Validates request `Origin` against `FRONTEND_URL` (`origins.js`) and verifies the task-scoped cryptographic preview token. Includes `25s` WebSocket ping/pong heartbeats and auto-redacts sensitive query parameters (`token`, `code`, `password`, `api_key`, `jwt`, etc.) from streamed URLs via `sanitizePreviewUrl`.

---

## 8. Data Models & Zod Structured Schemas

### Mongoose Models (`backend/src/models/`)

- **`User` (`User.js`):** `userId` (`usr_...`), `name`, `email` (unique), `passwordHash`, `profile` (`fullName`, `email`, `phone`, `address`, `location`, `age`, `professionalLink`, `portfolioOrResumeUrl`, `experienceSummary`, `resumeDocument`), timestamps.
- **`Task` (`Task.js`):** `taskId` (`task_...`), `userId`, `instruction`, `status` (`pending | planning | planned | running | paused | pending_form_approval | awaiting_approval | completed | stopped | failed`), `preferences` (credentials/doc paths masked in JSON), `understanding`, `plan`, `result`, `pendingApproval`, `progress`, `logs`, `error`, timestamps.
- **`ScheduledJob` (`ScheduledJob.js`):** `jobId` (`job_...`), `userId`, `name`, `instruction`, `preferences`, `frequency` (`weekly | daily | hourly`), `dayOfWeek` (`0–6`), `timeOfDay` (`"HH:MM"`), `enabled`, `headless`, `lastRunAt`, `nextRunAt`, `lastTaskId`, timestamps.

### Zod Output Schemas (`backend/src/schemas/taskSchemas.js`)

| Schema | Purpose | Key Output Fields |
| :--- | :--- | :--- |
| `TaskUnderstandingSchema` | Intent classification | `goal`, `taskType`, `workflowMode`, `requiresMultipleSites`, `requiresComparison`, `requiresApplicationOrForm`, `searchQueries` (1–5), `comparisonCriteria`, `requiredUserFields`, `entities`, `ambiguities` |
| `TaskPlanSchema` | Multi-step execution plan | `strategy`, `steps` (2–8 `PlanStepSchema` items with `requiresApproval`), `successCriteria` |
| `AgentDecisionSchema` | Step-by-step agent loop | `thought`, `decisionType` (`act \| request_user_input \| complete \| cannot_complete`), `toolName`, `actionArgs`, `userPromptType` (`select_option \| provide_details`), `candidateOptions`, `missingFields` (`MissingFieldSchema` incl. `fieldType: "file"`), `finalSummary`, `requiresApproval` |
| `ExtractedDataSchema` | Verified final results | `resultMode` (`comparison \| application \| general`), `summary`, `optionColumnLabel`, `comparisonColumns`, `items`, `totalFound`, `comparisonMetrics`, `applicationReport`, `unavailableOrUnverifiedNotes`, `confidenceNote` |
| `VoiceInterpretationSchema` | Speech transcription & translation | `detectedLanguage`, `originalTranscription`, `englishInstruction`, `preservedConstraints` |

---

## 9. Security, Safety Guardrails & Privacy

- **Human-in-the-Loop Risk Gate (`approvalService.js`):**
  - Allows `browser_fill_form` to prefill forms so users inspect `filledFieldsPreview` before final action.
  - Automatically pauses in `awaiting_approval` on destructive or financial/submission actions (`checkout`, `place order`, `complete order`, `pay now`, `payment`, `purchase`, `buy now`, `confirm order`, `submit`, `apply now`, `confirm`, `send application`, `register`, `delete account`, `bank transfer`, `finish`, `finalize`, or form `Enter` submissions).
  - Enforces a strict rule prohibiting job/internship applications from substituting generic "Contact Us" / inquiry forms.
  - Never attempts to bypass CAPTCHAs, Cloudflare Turnstile, or anti-bot gates (`parallelResearchService.js` + `agentLoopService.js`); reports blocks cleanly for human handling.
- **Credential & Document Path Masking:**
  - Site login passwords are never sent in Gemini prompts—Gemini only sees `{{TEST_PASSWORD}}` / `{{TEST_PASSWORD_N}}`, and real values are substituted right inside browser execution and scrubbed to `***` in stored cycle records, `pendingApproval`, and `Task.toJSON()`.
  - Uploaded file paths stay server-side under `backend/uploads/<userId>/`; Gemini sees `{{DOC_PATH_<KEY>}}` placeholders resolved only at `browser_file_upload` execution time.
- **Account Authentication & Scoping:**
  - Passwords hashed with Node `crypto.scrypt` + per-user random salt; stateless HMAC-SHA256 JWT verified on `/api/tasks`, `/api/schedules`, `/api/auth/me`, `/api/auth/profile`, and `/api/auth/documents`.
- **Transient Retry & Model Fallback (`recoveryService.js`, `geminiService.js`):**
  - Retries `502`/`503`/`504`, transient network disconnects (`ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `fetch failed`), and short `429` delays.
  - Places `429` models on a `60s` cooldown (`1h` for `404`) and falls back automatically across `gemini-3.1-flash-lite-preview` -> `gemini-3-flash-preview` -> `gemini-2.5-flash-lite` -> `gemini-4-hydrogen`.

---

## 10. Project Directory Structure

```text
webpilot-ai/
├── README.md
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       ├── server.js                           # Express 5 + WebSocket upgrade + DB + scheduler boot
│       ├── config/
│       │   ├── db.js                           # MongoDB connect with in-memory fallback
│       │   └── origins.js                      # Allowed frontend CORS / WS origin parser
│       ├── middleware/
│       │   └── authMiddleware.js               # Bearer JWT authentication guard
│       ├── models/
│       │   ├── User.js                         # Account credentials & Saved Basic Profile
│       │   ├── Task.js                         # Task lifecycle, logs, approvals & password masking
│       │   └── ScheduledJob.js                 # Weekly / daily / hourly recurring schedules
│       ├── schemas/
│       │   └── taskSchemas.js                  # Zod schemas for understanding, plan, loop, extraction, voice
│       ├── routes/
│       │   ├── authRoutes.js                   # /api/auth/*
│       │   ├── healthRoutes.js                 # /api/health/*
│       │   ├── taskRoutes.js                   # /api/tasks/* & preview-snapshot
│       │   └── scheduleRoutes.js               # /api/schedules/*
│       ├── controllers/
│       │   ├── authController.js
│       │   ├── taskController.js
│       │   └── scheduleController.js
│       ├── services/
│       │   ├── authService.js                  # scrypt hashing, JWT sign/verify, profile updates
│       │   ├── documentService.js              # User-scoped resume/document upload validation & storage
│       │   ├── geminiService.js                # Gemini SDK wrapper + retry & 429/404 model fallback
│       │   ├── taskUnderstandingService.js     # Instruction intent & entity classification
│       │   ├── taskPlannerService.js           # Step-by-step plan builder
│       │   ├── agentOrchestrator.js            # End-to-end task run, pause/resume/stop & HITL resume
│       │   ├── agentLoopService.js             # Observe -> Decide -> Act -> Verify Playwright loop
│       │   ├── approvalService.js              # Risk gate, pre-submit check & anti-misrouting guard
│       │   ├── browserPreviewService.js        # CDP screenshot/highlight streaming over /ws/preview
│       │   ├── browserAutomationService.js     # Standalone Playwright MCP automation helper
│       │   ├── dataExtractorService.js         # Evidence-grounded structured comparison/report extractor
│       │   ├── parallelResearchService.js      # Concurrent headless Playwright pool for multi-URL research
│       │   ├── playwrightMcpService.js         # @playwright/mcp client wrapper & CDP discovery
│       │   ├── mcpClientService.js             # Generic stdio MCP client + Gemini schema adapter
│       │   ├── recoveryService.js              # Backoff retry & error categorization
│       │   ├── schedulerService.js             # 60s recurring job runner & 15m approval reminder ticks
│       │   └── voiceService.js                 # Multilingual speech interpretation & English translation
│       ├── mcp/
│       │   └── liveWebMcpServer.js             # Custom stdio MCP test server
│       └── tools/
│           └── liveTools.js                    # Direct Gemini function-calling test tools
└── frontend/
    ├── .env.example
    ├── next.config.ts
    ├── package.json
    ├── tsconfig.json
    └── src/
        ├── app/
        │   ├── globals.css                     # Tailwind v4 warm cream/brown tactile theme
        │   ├── icon.svg                        # Animated geometric browser-compass SVG brand icon
        │   ├── layout.tsx                      # Root layout & Geist fonts
        │   └── page.tsx                        # Main entrypoint rendering DashboardShell
        ├── types/
        │   └── task.ts                         # TypeScript contracts (User, Task, Approval, Schedule)
        ├── lib/
        │   ├── api.ts                          # Typed REST API client + Bearer auth headers
        │   ├── utils.ts                        # Tailwind class merge utilities
        │   └── voiceNarration.ts               # Sanitized Web Speech API TTS helper
        └── components/
            ├── DashboardShell.tsx              # Auth gate, centered HITL/missing-info modal, polling, TTS hooks
            ├── Sidebar.tsx                     # Collapsible navigation (Dashboard, Tasks, Schedules, Settings)
            ├── Header.tsx                      # Top bar with live status, notifications & voice indicator
            ├── WebPilotLogo.tsx                # Orbiting compass geometric SVG logo
            ├── WelcomeSection.tsx              # Hero greeting banner
            ├── DashboardAnalytics.tsx          # 7-day bar chart, status donut chart, KPIs & quick CTA
            ├── TaskInputCard.tsx               # Prompt composer, voice mic, saved-profile tip, multi-site logins
            ├── ActiveTaskSection.tsx           # Running task progress banner + Pause/Resume/Stop controls
            ├── LiveBrowserPreview.tsx          # WebSocket live Chromium viewport + element highlight overlays
            ├── RecentTasks.tsx                 # Task history, status filters & quick actions
            ├── TaskDetailsView.tsx             # Full step timeline, cycle history & logs inspector
            ├── TaskResultBlocks.tsx            # Dynamic comparison tables, metrics & application reports
            ├── SchedulesPanel.tsx              # Weekly / daily / hourly schedule manager
            ├── SettingsPanel.tsx               # Browser toggles, AI Voice Narration switch, Saved Basic Details
            ├── AuthModal.tsx                   # Sign In / Create Account modal
            ├── NotificationCenter.tsx          # Pending approval & completion notification drawer
            ├── FeatureCards.tsx                # Platform capability highlights
            └── taskUiHelpers.ts                # Status colors, date formatters & progress helpers
```

---

## 11. Troubleshooting Guide

| Issue | Likely Cause | Fix |
| :--- | :--- | :--- |
| **Header shows `Backend Offline`** | Backend server isn't running on port `5000`, or `FRONTEND_URL` / `NEXT_PUBLIC_API_URL` mismatch | Run `npm run dev` inside `backend/`, verify `NEXT_PUBLIC_API_URL` in `frontend/.env.local`, and ensure `FRONTEND_URL` in `backend/.env` matches `http://localhost:3000`. |
| **`GEMINI_API_KEY is not configured`** | Missing or empty `GEMINI_API_KEY` in `backend/.env` | Add a valid Gemini API key to `backend/.env` and restart the backend server. |
| **Live Browser Preview stays blank or disconnected** | Missing/expired preview token or origin rejected by `/ws/preview` | Verify `FRONTEND_URL` matches your browser origin (no trailing slash mismatch) and check backend logs for Playwright/CDP launch output. |
| **Tasks / Profile reset after backend restart** | `MONGODB_URI` is unset or connection timed out (`15000ms`), triggering in-memory fallback | Start MongoDB locally or set a valid `MONGODB_URI` in `backend/.env`. Note: automated background schedules also require MongoDB (`schedulerService.js`). |
| **Playwright browser fails to launch** | Chromium binary missing or missing Linux libs | Run `npx playwright install chromium` (or `npx playwright install --with-deps chromium` on Linux) inside `backend/`. |
| **Voice Narration reads out raw symbols or won't stop** | Older browser speech queue or stale tab speech state | Toggle **AI Voice Narration** off in **Settings** (`stopSpeaking()` cancels active utterance immediately). `voiceNarration.ts` automatically strips URLs, UUIDs, and 6+ digit numeric IDs. |
