export type TaskStatus =
  | "pending"
  | "planning"
  | "planned"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed";

export interface TaskPreferences {
  maxResults?: number;
  [key: string]: string | number | boolean | undefined;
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
  reason: string;
  thought: string;
  decision: "pending" | "approved" | "rejected";
  comment?: string | null;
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
    status: "completed" | "failed" | "awaiting_approval";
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