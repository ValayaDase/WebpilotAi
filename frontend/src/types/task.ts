export type TaskStatus =
  | "pending"
  | "planning"
  | "planned"
  | "running"
  | "pending_form_approval"
  | "awaiting_approval"
  | "completed"
  | "failed";

export interface TestAccountConfig {
  username: string;
  password: string;
}

export interface TaskPreferences {
  maxResults?: number;
  allowTestAccountLogin?: boolean;
  testAccount?: TestAccountConfig;
  [key: string]:
    | string
    | number
    | boolean
    | TestAccountConfig
    | undefined;
}

export interface TaskUnderstanding {
  goal: string;
  taskType:
    | "search"
    | "research"
    | "comparison"
    | "extraction"
    | "navigation"
    | "other";
  searchQueries: string[];
  entities: {
    topic: string;
    location: string | null;
    maxResults: number | null;
  };
  ambiguities: string[];
}

export interface PlanStep {
  stepNumber: number;
  actionType:
    | "navigate"
    | "search"
    | "inspect"
    | "extract"
    | "compare"
    | "interact"
    | "summarize";
  description: string;
  target: string | null;
  expectedOutcome: string;
  requiresApproval: boolean;
}

export interface TaskPlan {
  strategy: string;
  steps: PlanStep[];
  successCriteria: string;
}

export interface TaskLog {
  message: string;
  timestamp: string;
}

export interface ExtractedItem {
  title: string;
  subtitle: string | null;
  locationOrContext: string | null;
  details: string;
  sourceUrl: string | null;
}

export interface ExtractedData {
  summary: string;
  items: ExtractedItem[];
  totalFound: number;
  confidenceNote: string;
}

export interface PendingApproval {
  action: {
    tool: string;
    args: Record<string, unknown>;
  };
  filledFieldsPreview?: Array<{ name: string; value: string }>;
  reason: string;
  thought: string;
  decision: "pending" | "approved" | "rejected";
  comment?: string | null;
  reminderCount?: number;
  lastReminderAt?: string | null;
  reminderIntervalMinutes?: number;
  requestedAt: string;
  resolvedAt: string | null;
}

export interface Task {
  id: string;
  instruction: string;
  status: TaskStatus;
  createdAt: string;
  updatedAt?: string;
  preferences?: TaskPreferences;
  understanding?: TaskUnderstanding | null;
  plan?: TaskPlan | null;
  logs?: TaskLog[];
  pendingApproval?: PendingApproval | null;
  result?: {
    status: "completed" | "failed" | "pending_form_approval" | "awaiting_approval";
    summary: string;
    totalCycles: number;
    recoveryAttempts?: number;
    cycles: Array<Record<string, unknown>>;
    extractedData?: ExtractedData | null;
  } | null;
  error?: string | null;
}

export interface CreateTaskPayload {
  instruction: string;
  preferences?: TaskPreferences;
}

export interface CreateTaskResponse {
  success: boolean;
  message: string;
  task: Task;
}

export interface GetTasksResponse {
  success: boolean;
  count: number;
  tasks: Task[];
}

export interface HealthResponse {
  success: boolean;
  message: string;
  status: "healthy" | string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
}

export interface TaskActionResponse {
  success: boolean;
  message: string;
  task: Task;
}

export interface ApprovalPayload {
  approved: boolean;
  comment?: string;
  headless?: boolean;
}

export type ScheduleFrequency = "weekly" | "daily" | "hourly";

export interface ScheduledJob {
  id: string;
  name: string;
  instruction: string;
  preferences?: TaskPreferences;
  frequency: ScheduleFrequency;
  dayOfWeek: number;
  timeOfDay: string;
  enabled: boolean;
  headless: boolean;
  lastRunAt: string | null;
  nextRunAt: string;
  lastTaskId: string | null;
  createdAt: string;
}

export interface CreateSchedulePayload {
  name: string;
  instruction: string;
  preferences?: TaskPreferences;
  frequency: ScheduleFrequency;
  dayOfWeek: number;
  timeOfDay: string;
  headless?: boolean;
}

export interface SchedulesResponse {
  success: boolean;
  count: number;
  jobs: ScheduledJob[];
}

export interface CreateScheduleResponse {
  success: boolean;
  message: string;
  job: ScheduledJob;
}

export interface ScheduleRunResponse {
  success: boolean;
  message: string;
  job: ScheduledJob;
  task: Task;
}