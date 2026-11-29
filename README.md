# WebPilot AI — Autonomous Browser Agent & Orchestration Platform

> **Your browser. Your instructions. Your AI agent.**  
> WebPilot AI is a full-stack autonomous web agent platform that understands natural-language instructions, creates step-by-step execution plans using **Google Gemini**, controls a real **Chromium** browser via **Playwright MCP (Model Context Protocol)**, pauses at sensitive actions (login, form submission, checkout/payment) for **Human-in-the-Loop (HITL)** approval, extracts **Zod-validated** structured data, and runs recurring scheduled workflows automatically.

---

## Table of Contents

1. [What Is This Project?](#1-what-is-this-project)
2. [Who Is It For? (Target Users & Use Cases)](#2-who-is-it-for-target-users--use-cases)
3. [Who Built It & Project Origin](#3-who-built-it--project-origin)
4. [Complete Tech Stack](#4-complete-tech-stack)
5. [System Architecture Diagram](#5-system-architecture-diagram)
6. [How It Works — Core Pipeline & Services](#6-how-it-works--core-pipeline--services)
7. [Workflows & Flowcharts](#7-workflows--flowcharts)
   - [End-to-End Task Execution & Approval Flowchart](#71-end-to-end-task-execution--approval-flowchart)
   - [Task Lifecycle State Machine](#72-task-lifecycle-state-machine)
   - [Observe → Decide → Act → Verify Sequence Diagram](#73-observe--decide--act--verify-sequence-diagram)
   - [Background Scheduler & Approval Reminder Flowchart](#74-background-scheduler--approval-reminder-flowchart)
   - [Frontend UI Navigation & Polling Flow](#75-frontend-ui-navigation--polling-flow)
8. [Step-by-Step User Flow (How to Use the App)](#8-step-by-step-user-flow-how-to-use-the-app)
9. [Installation & Setup Guide](#9-installation--setup-guide)
10. [REST API Reference](#10-rest-api-reference)
11. [Data Models & Zod Schemas](#11-data-models--zod-schemas)
12. [Security, Safety Guardrails & Error Recovery](#12-security-safety-guardrails--error-recovery)
13. [Project Directory Structure](#13-project-directory-structure)
14. [Troubleshooting Guide](#14-troubleshooting-guide)
15. [Current Limitations & Roadmap Notes](#15-current-limitations--roadmap-notes)

---

## 1. What Is This Project?

**WebPilot AI** turns plain English web tasks into autonomous browser sessions with strict schema validation and human safety controls.

Instead of brittle CSS/XPath scraping scripts, WebPilot AI operates a closed-loop AI agent:
1. **Understands** a natural-language instruction (e.g., *"Open 3 supplier sites with my test account, compare listings, fill the cart on the best one, and stop at checkout for my approval"*).
2. **Plans** a 2–6 step execution strategy before opening the browser.
3. **Executes** inside a real Chromium instance through `@playwright/mcp` using ARIA accessibility snapshots (`[ref=eXX]` element references) in an **Observe → Decide → Act → Verify** loop.
4. **Protects sensitive operations** using a rule-and-LLM risk evaluator (`assessActionRisk`) that pauses execution (`pending_form_approval`) before submitting forms, placing orders, paying, or logging in without explicit test-account opt-in.
5. **Extracts & Validates** observed webpage data into clean, structured cards/JSON validated against Zod schemas (`ExtractedDataSchema`).
6. **Automates recurring tasks** on `weekly`, `daily`, or `hourly` schedules with built-in background reminders if an approval stays pending.

---

## 2. Who Is It For? (Target Users & Use Cases)

| Audience | How They Use WebPilot AI | Example Instruction |
| :--- | :--- | :--- |
| **Procurement & Operations Teams** | Compare vendor/supplier listings across tabs, prepare carts/order forms, and review before checkout approval | *"Open 3 supplier sites with my test account, compare listings, fill the cart on the best one, and stop at checkout for my approval."* |
| **Researchers & Analysts** | Gather structured tables/lists from live web pages without writing custom scrapers | *"Research the top 5 AI conferences in India."* |
| **Job Seekers & Students** | Search portals and extract structured role listings up to a configured `maxResults` cap | *"Find React developer internships in Mumbai."* |
| **Automation & QA Engineers** | Experiment with MCP tool discovery, Playwright ARIA-driven browser actions, and safe HITL workflows | Using `/api/tasks/test-mcp`, `/api/tasks/automate`, or `/api/tasks/playwright-tools` |
| **Repeat Workflow Owners** | Run scheduled weekly/daily/hourly checks automatically and approve final actions when notified | Creating a `Weekly Supplier Restock Check` inside **Weekly Jobs** |

---

## 3. Who Built It & Project Origin

- **Project Name:** WebPilot AI (`WebpilotAi`)
- **Repository:** `https://github.com/ValayaDase/WebpilotAi.git`
- **Primary Author (from Git History):** `ValayaDase` (`valayadase2005@gmail.com`)
- **Development Milestones (Git Commits):**
  1. `02f5746` — *Build WebPilot AI foundation and autonomous browser agent pipeline* (Next.js frontend dashboard, Express API, Gemini integration, Zod schemas, Playwright MCP loop, stdio MCP server, and data extraction).
  2. `e784d9f` — *Add pending_form_approval status, form-submit guard, and approval reminders* (Human-in-the-loop form/checkout guard, `filledFieldsPreview`, recurring `ScheduledJob` scheduler, `SchedulesPanel` UI, and automatic pending approval reminders).

---

## 4. Complete Tech Stack

### Frontend (`frontend/`)
| Technology | Version | Purpose |
| :--- | :--- | :--- |
| **Next.js** | `16.4.6` | App Router React framework (`cacheComponents`, `partialPrefetching`, `reactCompiler`, Turbopack) |
| **React & React DOM** | `19.3.0` | Component UI rendering (`DashboardShell`, `TaskInputCard`, `RecentTasks`, `SchedulesPanel`) |
| **TypeScript** | `^5` | Static type safety across API clients and task/schedule models (`src/types/task.ts`) |
| **Tailwind CSS** | `4.3.3` | Styling via `@tailwindcss/turbopack` with warm neutral palette (`#FAF8F5`, `#F1EBE4`, `#493629`) |
| **Lucide React** | `^1.82.0` | Dashboard icons (`Compass`, `Sparkles`, `ShieldAlert`, `CalendarClock`, etc.) |
| **Geist Fonts** | `next/font/google` | `Geist` Sans & `Geist_Mono` typography |

### Backend (`backend/`)
| Technology | Version | Purpose |
| :--- | :--- | :--- |
| **Node.js (ESM)** | ES Modules | Server runtime (`"type": "module"`) |
| **Express** | `^5.3.0` | REST API routing, JSON parsing, CORS, and centralized error middleware |
| **Google GenAI SDK (`@google/genai`)** | `^3.6.1` | Calls Gemini (`apiVersion: "v1beta"`, default `gemini-3.1-flash-lite-preview` with automatic fallback chain) for structured JSON & tool calling |
| **Zod** | `^4.6.7` | Schema definition, `z.toJSONSchema()` generation for Gemini, and strict runtime validation |
| **MCP SDK (`@modelcontextprotocol/sdk`)** | `^1.32.2` | `Client` + `StdioClientTransport` + custom `McpServer` (`liveWebMcpServer.js`) |
| **Playwright MCP (`@playwright/mcp`)** | `^0.0.86` | Headed/headless Chromium browser server exposed as MCP tools |
| **Mongoose** | `^9.13.1` | MongoDB ODM for `Task` and `ScheduledJob` models (with automatic in-memory fallback) |
| **CORS & dotenv** | `^2.8.6` / `^18.0.10` | Cross-origin requests from Next.js (`localhost:3000`) and `.env` configuration |
| **Nodemon** | `^3.1.14` | Development auto-reload (`npm run dev`) |

---

## 5. System Architecture Diagram

```mermaid
flowchart TB
    User["User (Web Browser)"]

    subgraph Frontend["Frontend - Next.js 16 + React 19 (Port 3000)"]
        Shell["DashboardShell + 30s Active Task Polling"]
        Input["TaskInputCard (Instruction, maxResults, Test Account)"]
        TasksUI["RecentTasks (Plan, Run, Approval Banner, Extracted Results, Logs)"]
        SchedUI["SchedulesPanel (Weekly / Daily / Hourly Jobs)"]
        ApiLib["API Client (frontend/src/lib/api.ts)"]
        Shell --> Input
        Shell --> TasksUI
        Shell --> SchedUI
        Input --> ApiLib
        TasksUI --> ApiLib
        SchedUI --> ApiLib
    end

    subgraph Backend["Backend - Express 5 REST API (Port 5000)"]
        Routes["Routes: /api/health, /api/tasks, /api/schedules"]
        Controllers["Controllers: taskController, scheduleController"]

        subgraph AgentPipeline["Agent Orchestration Pipeline"]
            Orch["agentOrchestrator.js"]
            Understand["taskUnderstandingService.js"]
            Plan["taskPlannerService.js"]
            Loop["agentLoopService.js (Observe -> Decide -> Act -> Verify)"]
            Guard["approvalService.js (assessActionRisk)"]
            Extract["dataExtractorService.js (validateExtractedData)"]
            Recover["recoveryService.js (withRetry & Error Classification)"]
        end

        Scheduler["schedulerService.js (60s Interval: Due Jobs + Approval Reminders)"]
        McpWrap["mcpClientService.js & playwrightMcpService.js"]
        LiveTools["liveTools.js & liveWebMcpServer.js (stdio MCP)"]

        Routes --> Controllers
        Controllers --> Orch
        Controllers --> Scheduler
        Controllers --> LiveTools
        Orch --> Understand
        Orch --> Plan
        Orch --> Loop
        Orch --> Extract
        Loop --> Guard
        Loop --> McpWrap
        Understand --> Recover
        Plan --> Recover
        Loop --> Recover
        Extract --> Recover
        Scheduler --> Orch
    end

    subgraph External["External Services & Storage"]
        Gemini["Google Gemini API v1beta (gemini-3.1-flash-lite-preview + fallback)"]
        Playwright["@playwright/mcp -> Chromium Browser"]
        Mongo["MongoDB (Tasks & ScheduledJobs) or In-Memory Fallback"]
        Wiki["Wikipedia OpenSearch API & Public Webpages"]
    end

    User --> Shell
    ApiLib -->|HTTP JSON| Routes
    Recover -->|generateContent / JSON Schema| Gemini
    McpWrap -->|StdioClientTransport| Playwright
    LiveTools -->|HTTP fetch| Wiki
    Controllers --> Mongo
    Scheduler --> Mongo
```

---

## 6. How It Works — Core Pipeline & Services

WebPilot AI breaks browser automation into six clean, decoupled backend stages:

1. **Task Understanding (`taskUnderstandingService.js`)**
   - Sends the raw `instruction` and `preferences` to Gemini with `TaskUnderstandingSchema`.
   - Outputs structured JSON: `goal`, `taskType` (`search | research | comparison | extraction | navigation | other`), 1–3 `searchQueries`, `entities` (`topic`, `location`, `maxResults`), and `ambiguities`.

2. **AI Task Planning (`taskPlannerService.js`)**
   - Converts the structured understanding into an ordered `TaskPlanSchema` containing:
     - `strategy`: One-sentence execution approach.
     - `steps`: 2–6 sequential steps (`navigate`, `search`, `inspect`, `extract`, `compare`, `interact`, `summarize`), each with `target`, `expectedOutcome`, and `requiresApproval`.
     - `successCriteria`: Condition proving completion.

3. **Observe → Decide → Act → Verify Loop (`agentLoopService.js`)**
   - Spawns a Chromium session via `createPlaywrightMcpClient({ headless })` running `node_modules/@playwright/mcp/cli.js --browser=chromium` (or reuses the live session from `pausedBrowserSessions` when resuming after human approval).
   - Runs up to `maxCycles = 20` (and aborts after `maxConsecutiveFailures = 3`):
     - **Observe:** Calls `browser_snapshot` to retrieve `pageUrl`, `pageTitle`, and up to 25,000 characters of the ARIA tree (`[ref=eXX]` targets).
     - **Decide:** Sends current observation, task plan, and prior cycles to Gemini (`AgentDecisionSchema`), masking any `testAccount.password` as `{{TEST_PASSWORD}}`. Gemini returns `decisionType` (`act`, `complete`, or `cannot_complete`), `toolName`, `actionArgs`, `requiresApproval`, and `finalSummary`.
     - **Approval Gate (`approvalService.js`):** Before acting, `assessActionRisk()` evaluates whether the action needs human approval (e.g., checkout, payment, finish/finalize, form submit, unconfigured login). If yes, execution pauses cleanly as `pending_form_approval` with `filledFieldsPreview` and keeps the live Playwright session open in `pausedBrowserSessions`.
     - **Act:** Filters `actionArgs` against `TOOL_ALLOWED_ARGS` (removing `null` and schema-invalid keys), substitutes `{{TEST_PASSWORD}}` at the last moment, and invokes the Playwright MCP tool (`browser_navigate`, `browser_navigate_back`, `browser_click`, `browser_type`, `browser_fill_form`, `browser_press_key`, `browser_select_option`, `browser_wait_for`, `browser_tabs`).
     - **Verify:** Waits briefly for navigation/SPA transitions after clicks and pre-approved actions (`waitAndObserveAfterAction`), checks post-action snapshots, and verifies login redirects/error banners before continuing. Failed actions trigger a 1-second `browser_wait_for` and attach a `recoveryHint` for the next cycle.

4. **Data Extraction & Validation (`dataExtractorService.js`)**
   - Once the loop ends with `completed`, takes the latest up to 3 page observations plus `rawSummary` and prompts Gemini against `ExtractedDataSchema`.
   - `validateExtractedData()` trims strings, strips non-`http://`/`https://` URLs, slices `items` to `preferences.maxResults`, and enforces `totalFound === items.length`.

5. **Human Approval Resolution (`agentOrchestrator.js` → `resolveTaskApproval`)**
   - When the user clicks **Approve & Submit** or **Reject** in the dashboard (or calls `POST /api/tasks/:id/approval`):
     - **Rejected:** Closes any paused browser session via `closePausedBrowserSession`, marks the task `failed`, saves the rejection comment, and halts.
     - **Approved:** Logs approval, preserves `previousCycles` and unmasked `preferences`, and resumes `executeTaskWithBrowser` inside the **same live Playwright session** by executing the pre-approved `approvedAction`, verifying navigation/login success, and continuing the remaining steps.

6. **Background Scheduler & Reminders (`schedulerService.js`)**
   - Starts a 60-second background interval (`startScheduler()`).
   - **Due Jobs:** Queries MongoDB for enabled `ScheduledJob` items where `nextRunAt <= now`, spawns a new `Task`, executes it in headless mode (`headless: true`), and computes the next run time (`hourly`, `daily`, or `weekly`).
   - **Approval Reminders:** Scans tasks in `pending_form_approval` / `awaiting_approval` and appends reminder logs (`Reminder #N`) every `reminderIntervalMinutes` (defaults to `15` minutes).

---

## 7. Workflows & Flowcharts

### 7.1 End-to-End Task Execution & Approval Flowchart

```mermaid
flowchart TD
    Start(["User Submits Instruction & Preferences"]) --> CreateTask["POST /api/tasks -> Status: pending"]
    CreateTask --> Choice{"User Action"}

    Choice -->|Click Plan| Orch["orchestrateTask: Understand + Plan (Gemini + Zod)"]
    Orch -->|Success| Planned["Status: planned"]
    Orch -->|Error| FailedPlan["Status: failed"]

    Choice -->|Click Run Browser| CheckPlan{"Already Planned?"}
    Planned -->|Click Run Browser| CheckPlan
    CheckPlan -->|No| OrchRun["Run orchestrateTask first"]
    OrchRun --> Running
    CheckPlan -->|Yes| Running["Status: running -> Launch Playwright MCP Chromium"]

    Running --> CycleCheck{"Cycle <= 20?"}
    CycleCheck -->|No| MaxFail["Status: failed (Max cycles reached)"]
    CycleCheck -->|Yes| Observe["1. OBSERVE: browser_snapshot (URL, Title, ARIA Snapshot)"]

    Observe --> PreApproved{"Pre-approved Action Pending?"}
    PreApproved -->|Yes| ActStep["3. ACT: Execute Pre-approved Tool"]
    PreApproved -->|No| Decide["2. DECIDE: Gemini AgentDecisionSchema"]

    Decide --> DecType{"decisionType?"}
    DecType -->|complete| Extract["extractStructuredData (Zod Validated)"]
    Extract --> Completed(["Status: completed"])
    DecType -->|cannot_complete| BlockedFail(["Status: failed"])
    DecType -->|act| RiskGate{"assessActionRisk: Sensitive Action?"}

    RiskGate -->|Yes: Checkout / Submit / Pay / Unconfigured Auth| Pause["Save pendingApproval + filledFieldsPreview"]
    Pause --> PendingApproval(["Status: pending_form_approval"])
    PendingApproval --> HumanDecision{"User Approves or Rejects?"}
    HumanDecision -->|Reject| RejectFail(["Status: failed"])
    HumanDecision -->|Approve| Resume["Resume executeTaskWithBrowser with approvedAction"]
    Resume --> Running

    RiskGate -->|No: Safe Navigate / Search / Fill Form / Cart| ActStep
    ActStep --> Verify["4. VERIFY: Post-action Snapshot & Diff Check"]
    Verify --> VerifyOk{"Passed?"}
    VerifyOk -->|Yes| ResetFail["consecutiveFailures = 0 -> Record Cycle"]
    ResetFail --> CycleCheck
    VerifyOk -->|No| IncFail["consecutiveFailures += 1, Wait 1s, Add recoveryHint"]
    IncFail --> MaxConsec{"consecutiveFailures >= 3?"}
    MaxConsec -->|Yes| ConsecFail(["Status: failed"])
    MaxConsec -->|No| CycleCheck
```

### 7.2 Task Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> pending : POST /api/tasks or Scheduled Job Trigger
    pending --> planning : POST /api/tasks/:id/orchestrate or /execute
    planning --> planned : Understanding + Plan Generated
    planning --> failed : Gemini / Schema Error
    planned --> running : POST /api/tasks/:id/execute
    pending --> running : Direct /execute (auto-plans first)
    running --> pending_form_approval : Sensitive Submit / Checkout / Auth Detected
    running --> completed : decisionType = complete + Data Extracted
    running --> failed : cannot_complete / 3 Consecutive Failures / 20 Cycles
    pending_form_approval --> running : POST /api/tasks/:id/approval (approved = true)
    pending_form_approval --> failed : POST /api/tasks/:id/approval (approved = false)
    completed --> [*]
    failed --> [*]
```

### 7.3 Observe → Decide → Act → Verify Sequence Diagram

```mermaid
sequenceDiagram
    actor User
    participant UI as Next.js Frontend
    participant API as Express Backend
    participant Gemini as Google Gemini API
    participant MCP as Playwright MCP (Chromium)
    participant DB as MongoDB / In-Memory Store

    User->>UI: Enter instruction + submit
    UI->>API: POST /api/tasks
    API->>DB: Save task (status: "pending")
    DB-->>UI: Task created

    User->>UI: Click "Run Browser"
    UI->>API: POST /api/tasks/:id/execute
    API->>Gemini: Understand task + Create 2-6 step plan
    Gemini-->>API: TaskUnderstanding + TaskPlan
    API->>DB: Update status "planned" -> "running"

    API->>MCP: Connect stdio (@playwright/mcp --browser=chromium)
    loop Up to 20 cycles
        API->>MCP: browser_snapshot()
        MCP-->>API: Page URL, Title, ARIA refs [eXX]
        API->>Gemini: Decide next action (secrets masked as {{TEST_PASSWORD}})
        Gemini-->>API: AgentDecision (act / complete / cannot_complete)

        alt Sensitive action (submit / checkout / payment / auth)
            API->>DB: Save status "pending_form_approval" + keep MCP session open
            API-->>UI: Paused awaiting human approval
            User->>UI: Click "Approve & Submit"
            UI->>API: POST /api/tasks/:id/approval { approved: true }
            API->>MCP: Reuse existing session & execute approvedAction
            API->>MCP: Wait & browser_snapshot() (Verify navigation/login)
        else Safe action (navigate / search / browser_fill_form / add to cart)
            API->>MCP: callTool(toolName, resolvedArgs)
            MCP-->>API: Tool output
            API->>MCP: browser_snapshot() (Verify)
            MCP-->>API: Post-action state
        end
    end

    API->>Gemini: Extract structured items (ExtractedDataSchema)
    Gemini-->>API: Validated items + summary
    API->>DB: Save status "completed" + result + logs
    API-->>UI: Return completed task
```

### 7.4 Background Scheduler & Approval Reminder Flowchart

```mermaid
flowchart TD
    Boot(["Backend Server Starts"]) --> InitSched["startScheduler() -> setInterval every 60s"]
    InitSched --> DbCheck{"MongoDB Connected?"}
    DbCheck -->|No| Skip["Skip background tick"]
    DbCheck -->|Yes| FindDue["Query ScheduledJob: enabled=true AND nextRunAt <= now"]

    FindDue --> LoopJobs["For each due job not in activeRunningJobs"]
    LoopJobs --> CreateJobTask["Create Task + Update lastRunAt, nextRunAt, lastTaskId"]
    CreateJobTask --> RunHeadless["Run executeTaskWithBrowser (headless: true, maxCycles: 15)"]

    FindDue --> CheckReminders["processPendingApprovalReminders()"]
    CheckReminders --> QueryPending["Find Tasks in pending_form_approval / awaiting_approval"]
    QueryPending --> ElapsedCheck{"Elapsed >= reminderIntervalMinutes (default 15m)?"}
    ElapsedCheck -->|Yes| LogRemind["Increment reminderCount, update lastReminderAt, append log"]
    ElapsedCheck -->|No| DoneTick["Tick complete"]
    LogRemind --> DoneTick
```

### 7.5 Frontend UI Navigation & Polling Flow

```mermaid
flowchart LR
    Load(["App Opens -> DashboardShell"]) --> Init["Parallel Init: checkBackendHealth, fetchTasks, fetchSchedules"]
    Init --> HeaderBar["Header: Health Pill + Pending Approval Badge"]
    Init --> SideNav["Sidebar Navigation"]

    SideNav -->|"dashboard / new-task"| MainView["WelcomeSection + TaskInputCard + FeatureCards + RecentTasks"]
    SideNav -->|schedules| SchedView["SchedulesPanel (Create, Run Now, Pause, Delete)"]
    SideNav -->|task-history| HistView["Task History Header + RecentTasks"]
    SideNav -->|"browser-activity / reports / settings"| Placeholder["Construction Placeholder + Return to Dashboard"]

    Init --> ActiveCheck{"Any Task Active or Pending Approval?"}
    ActiveCheck -->|"Yes (planning / running / pending_form_approval / awaiting_approval)"| Poll["Poll GET /api/tasks every 30s"]
    Poll --> ActiveCheck
    ActiveCheck -->|No| Idle["Idle (Updates on User Action)"]
```

---

## 8. Step-by-Step User Flow (How to Use the App)

### A. Running a One-Off Browser Task
1. Open the dashboard at `http://localhost:3000`.
2. Confirm the top-right status pill shows **System Ready** (`GET /api/health`).
3. In the **New Instruction** card:
   - Choose **Max results** (`5`, `10`, `25`, or `50`).
   - Type a natural-language task (or click one of the 4 **Example task suggestions**).
   - *(Optional)* Click **Optional: Add Test Account Credentials** to supply a test username/password for login workflows (`allowTestAccountLogin: true`).
4. Click **Submit Task** — the task appears in **Recent Tasks** with status `pending`.
5. Choose how to proceed:
   - Click **Plan** to inspect the AI-generated understanding and 2–6 step plan (`planned`) before running anything.
   - Click **Run Browser** to launch Chromium (`headless: false`) and watch the agent execute in real time.

### B. Approving or Rejecting a Paused Form / Checkout (`pending_form_approval`)
1. When the agent fills out a form or cart and reaches a **Submit**, **Pay**, **Place Order**, or **Checkout** action, it pauses automatically.
2. The dashboard displays:
   - A top **Pending Approval** alert banner (`Header` pill + `DashboardShell` alert).
   - An inline **Pending Form / Checkout Approval Required** card on the task showing the reason, `Next Action` tool, reminder count, and `Filled Form Values Preview`.
3. Click **Approve & Submit** to let the agent execute that final action and finish extraction, or **Reject** to cancel safely (`failed`).
4. While waiting, the frontend polls `/api/tasks` every 30 seconds, and the backend logs automatic reminders every 15 minutes (configurable via `preferences.reminderMinutes`).

### C. Scheduling Weekly, Daily, or Hourly Jobs
1. Click **Weekly Jobs** in the left sidebar.
2. Fill in **Job Name**, **Frequency** (`weekly`, `daily`, or `hourly`), **Day** (for weekly), **Time**, **Agent Instruction**, and optional test account credentials.
3. Click **Create Weekly Job**.
4. Use **Run Now** to test-trigger the job immediately in the background (`headless: true`), the **Power** button to pause/resume the schedule, or the **Trash** icon to delete it.

---

## 9. Installation & Setup Guide

### Prerequisites
- **Node.js** (v18+ or v20+ recommended; ES modules & built-in `fetch` / `crypto.randomUUID` are used)
- **npm**
- **Google Gemini API Key** (from Google AI Studio)
- **MongoDB** *(Optional)* — If `MONGODB_URI` is omitted or unreachable, the backend automatically falls back to an in-memory store for tasks and schedules.

### 1. Clone the Repository
```bash
git clone https://github.com/ValayaDase/WebpilotAi.git
cd WebpilotAi
```

### 2. Configure & Start the Backend
```bash
cd backend
npm install
```

Create a `backend/.env` file:
```env
PORT=5000
FRONTEND_URL=http://localhost:3000

# Optional: Remove or leave blank to use the built-in in-memory store
MONGODB_URI=mongodb://localhost:27017/webpilot-ai

# Required: Google Gemini API configuration
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.1-flash-lite-preview
```

Start the backend server:
```bash
# Development (with nodemon auto-reload)
npm run dev

# Production
npm start
```
The backend will listen at `http://localhost:5000`.

### 3. Configure & Start the Frontend
Open a second terminal:
```bash
cd frontend
npm install
```

*(Optional)* Create `frontend/.env.local` if your backend runs on a non-default URL:
```env
NEXT_PUBLIC_API_URL=http://localhost:5000
```

Start the frontend server:
```bash
# Development
npm run dev

# Production build & start
npm run build
npm start

# Lint check
npm run lint
```
Open `http://localhost:3000` in your browser.

---

## 10. REST API Reference

Base URL: `http://localhost:5000`

### Health Endpoints (`/api/health`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Checks if the Express server is running (`status: "healthy"`). |
| `GET` | `/api/health/ai` | Tests live connectivity to Google Gemini using `GEMINI_API_KEY`. |

### Task & Agent Endpoints (`/api/tasks`)
| Method | Endpoint | Body / Params | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks` | `{ instruction, preferences? }` | Creates a new `pending` task. |
| `GET` | `/api/tasks` | — | Lists all tasks ordered newest to oldest. |
| `GET` | `/api/tasks/pending-approvals` | — | Lists tasks waiting in `pending_form_approval` or `awaiting_approval`. |
| `GET` | `/api/tasks/:id` | `id` (`task_...`) | Returns full task details, plan, extracted data, and logs. |
| `POST` | `/api/tasks/:id/orchestrate` | `id` | Runs Understanding + Planning (`planning` → `planned`). |
| `POST` | `/api/tasks/:id/execute` | `{ headless?: boolean }` | Plans (if needed) and runs the browser agent loop + extraction. |
| `POST` | `/api/tasks/:id/approval` | `{ approved: boolean, comment?: string, headless?: boolean }` | Approves (resumes execution) or rejects a paused task. |

### Developer, MCP & Diagnostic Task Endpoints (`/api/tasks`)
| Method | Endpoint | Body | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tasks/understand` | `{ instruction, preferences? }` | Standalone Task Understanding preview without saving a task. |
| `POST` | `/api/tasks/plan` | `{ instruction, preferences? }` | Standalone Understanding + Plan preview without saving a task. |
| `POST` | `/api/tasks/extract` | `{ instruction, url?, content?, preferences? }` | Fetches `url` (or reads `content`) and returns Zod-validated structured items. |
| `POST` | `/api/tasks/test-tools` | `{ instruction }` | Tests Gemini function calling using `liveTools.js` (`search_wikipedia`, `fetch_webpage`, `get_saved_tasks`). |
| `POST` | `/api/tasks/test-mcp` | `{ instruction }` | Spawns custom `liveWebMcpServer.js` over stdio and runs Gemini tool calling via MCP. |
| `GET` | `/api/tasks/playwright-tools` | — | Lists all tools exposed by `@playwright/mcp`. |
| `POST` | `/api/tasks/test-playwright` | `{ url?, headless? }` | Navigates to a URL via Playwright MCP and returns a snapshot preview. |
| `POST` | `/api/tasks/automate` | `{ instruction, headless? }` | Runs `runBrowserAutomation` with Gemini function calling + safe Playwright MCP tools. |

### Scheduled Job Endpoints (`/api/schedules`)
| Method | Endpoint | Body | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/schedules` | — | Lists all configured scheduled jobs. |
| `POST` | `/api/schedules` | `{ name, instruction, frequency, dayOfWeek, timeOfDay, headless?, preferences? }` | Creates a `weekly`, `daily`, or `hourly` scheduled workflow. |
| `PATCH` | `/api/schedules/:id` | `{ enabled?, headless? }` | Pauses/enables a schedule or toggles headless mode. |
| `DELETE` | `/api/schedules/:id` | — | Deletes a scheduled job. |
| `POST` | `/api/schedules/:id/run-now` | `{ wait?: boolean }` | Triggers a scheduled job immediately (background by default). |

---

## 11. Data Models & Zod Schemas

### MongoDB / API Models (`backend/src/models/`)
- **`Task` (`Task.js`):**
  - `taskId` (`String`, unique, exposed as `id` in JSON), `instruction` (`String`), `status` (`pending | planning | planned | running | pending_form_approval | awaiting_approval | completed | failed`), `preferences` (`Mixed`), `understanding` (`Mixed`), `plan` (`Mixed`), `result` (`Mixed`), `pendingApproval` (`Mixed`), `logs` (`[{ message, timestamp }]`), `error` (`String | null`), `createdAt`, `updatedAt`.
- **`ScheduledJob` (`ScheduledJob.js`):**
  - `jobId` (`String`, unique, exposed as `id` in JSON), `name` (`String`), `instruction` (`String`), `preferences` (`Mixed`), `frequency` (`weekly | daily | hourly`), `dayOfWeek` (`0-6`, default `1`), `timeOfDay` (`"HH:MM"`, default `"09:00"`), `enabled` (`Boolean`, default `true`), `headless` (`Boolean`, default `true`), `lastRunAt`, `nextRunAt`, `lastTaskId`, `createdAt`, `updatedAt`.

### Gemini Structured Output Schemas (`backend/src/schemas/taskSchemas.js`)
| Schema | Used By | Output Fields |
| :--- | :--- | :--- |
| `TaskUnderstandingSchema` | `taskUnderstandingService.js` | `goal`, `taskType`, `searchQueries` (1–3), `entities` (`topic`, `location`, `maxResults`), `ambiguities` |
| `TaskPlanSchema` | `taskPlannerService.js` | `strategy`, `steps` (2–6 `PlanStepSchema` objects with `stepNumber`, `actionType`, `description`, `target`, `expectedOutcome`, `requiresApproval`), `successCriteria` |
| `AgentDecisionSchema` | `agentLoopService.js` | `thought`, `decisionType` (`act \| complete \| cannot_complete`), `toolName`, `actionArgs`, `finalSummary`, `requiresApproval` |
| `ExtractedDataSchema` | `dataExtractorService.js` | `summary`, `items` (`title`, `subtitle`, `locationOrContext`, `details`, `sourceUrl`), `totalFound`, `confidenceNote` |

### Sample Task Creation Request (`POST /api/tasks`)
```json
{
  "instruction": "Find React developer internships in Mumbai.",
  "preferences": {
    "maxResults": 10
  }
}
```

---

## 12. Security, Safety Guardrails & Error Recovery

- **Human-in-the-Loop Risk Gate (`approvalService.js`):**
  - Allows `browser_fill_form` to populate inputs automatically so the user can inspect `filledFieldsPreview` before submission.
  - Always pauses for approval when detecting keywords such as `checkout`, `place order`, `complete order`, `complete purchase`, `pay now`, `payment`, `purchase`, `buy now`, `confirm order`, `submit`, `apply now`, `confirm`, `send application`, `register`, `delete account`, `bank transfer`, `finish`, `finalize`, or `Enter` key submissions outside search/allowed auth.
  - Pauses on authentication actions (`sign in`, `log in`, `login`, `password`, `otp`, `create account`) unless `preferences.allowTestAccountLogin` or `preferences.testAccount` is explicitly configured.
- **Credential & Secret Masking:**
  - `testAccount.password` is **never** sent to Gemini prompts — Gemini only sees `"Available in environment/secret placeholder \"{{TEST_PASSWORD}}\""`.
  - Actual passwords are substituted only inside `executeBrowserAction` right before passing args to Playwright MCP.
  - Cycle records, `pendingApproval.action.args`, and Mongoose `toJSON()` outputs mask passwords as `***`.
- **URL Sanitization:**
  - `validateExtractedData` validates every extracted `sourceUrl` via `new URL()` and drops anything that is not `http:` or `https:`.
- **Transient Retry & Automatic Model Fallback (`recoveryService.js` + `geminiService.js`):**
  - `withRetry` retries transient `502`, `503`, `504`, network errors (`ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, `fetch failed`), and short `429` rate limits (`retryDelay <= 5s`).
  - If a model hits a `429` rate/quota limit or `404` unavailability, `geminiService.js` puts that model in a temporary cooldown (`60s` for `429`, `1h` for `404`) and automatically falls back across `gemini-3.1-flash-lite-preview` → `gemini-3-flash-preview` → `gemini-2.5-flash-lite` → `gemini-4-hydrogen`.

---

## 13. Project Directory Structure

```text
WebpilotAi/
├── README.md
├── backend/
│   ├── package.json
│   ├── .env                          # Local environment secrets (not committed)
│   └── src/
│       ├── server.js                 # Express app, CORS, route mounting, DB + scheduler boot
│       ├── config/
│       │   └── db.js                 # MongoDB connection with graceful in-memory fallback
│       ├── models/
│       │   ├── Task.js               # Mongoose Task schema & password-masking toJSON
│       │   └── ScheduledJob.js       # Mongoose ScheduledJob schema (weekly/daily/hourly)
│       ├── schemas/
│       │   └── taskSchemas.js        # Zod schemas (Understanding, Plan, Decision, Extraction)
│       ├── routes/
│       │   ├── healthRoutes.js       # /api/health & /api/health/ai
│       │   ├── taskRoutes.js         # /api/tasks/* routes
│       │   └── scheduleRoutes.js     # /api/schedules/* routes
│       ├── controllers/
│       │   ├── taskController.js     # Task CRUD, orchestration, execution, approval & MCP tests
│       │   └── scheduleController.js # Schedule CRUD & manual trigger handlers
│       ├── services/
│       │   ├── geminiService.js      # Gemini SDK wrapper (text, structured JSON, runWithTools)
│       │   ├── taskUnderstandingService.js
│       │   ├── taskPlannerService.js
│       │   ├── agentOrchestrator.js  # Lifecycle orchestration, browser execution & approval resume
│       │   ├── agentLoopService.js   # Observe -> Decide -> Act -> Verify loop (max 20 cycles)
│       │   ├── approvalService.js    # Risk assessment & HITL submit/checkout/auth guard
│       │   ├── dataExtractorService.js
│       │   ├── recoveryService.js    # Retry backoff & error classification
│       │   ├── schedulerService.js   # 60s background job runner & approval reminder logger
│       │   ├── mcpClientService.js   # Generic stdio MCP client + Gemini schema adapter
│       │   ├── playwrightMcpService.js
│       │   └── browserAutomationService.js
│       ├── mcp/
│       │   └── liveWebMcpServer.js   # Custom stdio MCP server (search_wikipedia, fetch_webpage)
│       └── tools/
│           └── liveTools.js          # Direct Gemini tools (+ get_saved_tasks)
└── frontend/
    ├── package.json
    ├── next.config.ts
    ├── tsconfig.json
    └── src/
        ├── app/
        │   ├── globals.css           # Tailwind v4 theme variables & warm palette
        │   ├── layout.tsx            # Root layout & Geist fonts
        │   └── page.tsx              # Entry page rendering DashboardShell
        ├── types/
        │   └── task.ts               # TypeScript interfaces for Tasks, Approvals & Schedules
        ├── lib/
        │   └── api.ts                # Typed fetch wrapper for backend REST API
        └── components/
            ├── DashboardShell.tsx    # Main app shell, state management & 30s polling
            ├── Sidebar.tsx           # Collapsible responsive navigation sidebar
            ├── Header.tsx            # Top bar with health indicator & pending approval badge
            ├── WelcomeSection.tsx    # Hero greeting
            ├── TaskInputCard.tsx     # Instruction form, maxResults, test credentials & suggestions
            ├── FeatureCards.tsx      # Platform capability preview cards
            ├── RecentTasks.tsx       # Task list, Plan/Run actions, Approval UI, Results & Logs
            └── SchedulesPanel.tsx    # Weekly/daily/hourly job creation & management UI
```

---

## 14. Troubleshooting Guide

| Issue | Likely Cause | Fix |
| :--- | :--- | :--- |
| **Header shows `Backend Offline`** | Backend is not running on port `5000`, or `FRONTEND_URL` / `NEXT_PUBLIC_API_URL` mismatch | Start `backend` (`npm run dev`), check `NEXT_PUBLIC_API_URL` in `frontend/.env.local`, and ensure `FRONTEND_URL` in `backend/.env` matches the frontend origin (`http://localhost:3000`). |
| **`GEMINI_API_KEY is not configured in backend/.env.`** | Missing or empty `GEMINI_API_KEY` | Add a valid Gemini API key to `backend/.env` and restart the backend server. |
| **HTTP `429` / `RESOURCE_EXHAUSTED` error** | Gemini API quota or per-minute rate limit exceeded | Automatic fallback handles single-model limits; if all models hit quota, wait before retrying or update `GEMINI_MODEL` / `GEMINI_API_KEY` in `backend/.env` (default `gemini-3.1-flash-lite-preview`). |
| **Data resets when backend restarts** | `MONGODB_URI` is not set or MongoDB connection timed out (`5000ms`), so in-memory fallback is active | Start MongoDB locally or configure a valid `MONGODB_URI` in `backend/.env`. |
| **Playwright browser fails to launch** | Chromium binary for Playwright is missing or blocked in the environment | Ensure `@playwright/mcp` dependencies and Playwright Chromium browser binaries are installed (`npx playwright install chromium` inside `backend/` if needed). |

---

## 15. Current Limitations & Roadmap Notes

- **Sidebar Preview Tabs:** In `DashboardShell.tsx`, the **Browser Activity**, **Reports**, and **Settings** navigation views currently display informational placeholder panels directing users to **Recent Tasks → Details** for cycle logs and extracted data.
- **In-Memory Scheduler Mode:** While task creation, planning, execution, and schedule CRUD all work without MongoDB, the 60-second background job/reminder tick (`checkDueJobs`) and automatic background execution of scheduled jobs require an active `MONGODB_URI` connection (`schedulerService.js`).
- **Automated Tests:** `backend/package.json` currently uses the default placeholder `"test"` script (`no test specified`), and verification is performed via the API endpoints and frontend lint/build checks.

