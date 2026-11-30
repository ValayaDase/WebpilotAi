export type TaskStatus =
  | "pending"
  | "planning"
  | "planned"
  | "running"
  | "paused"
  | "pending_form_approval"
  | "awaiting_approval"
  | "completed"
  | "stopped"
  | "failed";

export interface TestAccountConfig {
  username: string;
  password: string;
}

export interface SiteTestAccount extends TestAccountConfig {
  site: string;
}

export interface SavedDocumentRef {
  docId: string;
  originalName: string;
  mimeType?: string;
  sizeBytes?: number;
  uploadedAt?: string;
}

export interface UserProfileConfig {
  fullName?: string;
  email?: string;
  phone?: string;
  address?: string;
  location?: string;
  age?: string;
  professionalLink?: string;
  portfolioOrResumeUrl?: string;
  experienceSummary?: string;
  [key: string]: string | undefined;
}

export interface SavedUserProfile {
  fullName?: string;
  email?: string;
  phone?: string;
  address?: string;
  location?: string;
  age?: string;
  professionalLink?: string;
  portfolioOrResumeUrl?: string;
  experienceSummary?: string;
  resumeDocument?: SavedDocumentRef | null;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  profile?: SavedUserProfile;
  createdAt?: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  token: string;
  user: AuthUser;
}

export interface UserProfileConfigBase_UNUSED {
  _unused?: never;
}

export interface VoiceInputMetadata {
  detectedLanguage:
    | "Marathi"
    | "Hindi"
    | "English"
    | "Marathi-English"
    | "Hindi-English"
    | "Other";
  originalTranscription: string;
  englishInstruction: string;
  preservedConstraints?: string[];
}

export interface CandidateOption {
  id: string;
  title: string;
  source: string | null;
  locationOrPrice: string | null;
  summary: string;
  url: string | null;
}

export interface MissingField {
  key: string;
  label: string;
  fieldType: "text" | "email" | "tel" | "url" | "textarea" | "file";
  required: boolean;
}

export interface TaskPreferences {
  maxResults?: number;
  allowTestAccountLogin?: boolean;
  testAccount?: TestAccountConfig;
  testAccounts?: SiteTestAccount[];
  userProfile?: UserProfileConfig;
  uploadedDocuments?: Record<string, SavedDocumentRef>;
  voiceInput?: VoiceInputMetadata;
  englishInstruction?: string;
  selectedOption?: CandidateOption | null;
  [key: string]:
    | string
    | number
    | boolean
    | TestAccountConfig
    | SiteTestAccount[]
    | UserProfileConfig
    | Record<string, SavedDocumentRef>
    | VoiceInputMetadata
    | CandidateOption
    | null
    | undefined;
}

export interface TaskUnderstanding {
  goal: string;
  taskType:
    | "search"
    | "research"
    | "comparison"
    | "product_comparison"
    | "application"
    | "form_filling"
    | "extraction"
    | "navigation"
    | "other";
  workflowMode?:
    | "general"
    | "multi_site_research"
    | "product_comparison"
    | "application_form"
    | "extraction";
  requiresMultipleSites?: boolean;
  requiresComparison?: boolean;
  requiresApplicationOrForm?: boolean;
  comparisonCriteria?: string[];
  requiredUserFields?: string[];
  searchQueries: string[];
  entities: {
    topic: string;
    location: string | null;
    budgetOrLimit?: string | null;
    specsOrRequirements?: string | null;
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

export interface ComparisonColumn {
  key: string;
  label: string;
}

export interface DynamicAttribute {
  key: string;
  value: string | null;
}

export interface ExtractedItem {
  title: string;
  subtitle: string | null;
  locationOrContext: string | null;
  details: string;
  sourceUrl: string | null;
  sourceSite?: string | null;
  price?: string | null;
  numericPrice?: number | null;
  currency?: string | null;
  variant?: string | null;
  specifications?: string | null;
  rating?: string | null;
  availability?: string | null;
  deliveryOrTimeline?: string | null;
  sellerOrOrganization?: string | null;
  attributes?: DynamicAttribute[] | null;
  rank?: number | null;
  rankReason?: string | null;
  verificationStatus?: "verified" | "unavailable" | "outdated" | "unverified" | null;
}

export interface ComparisonMetrics {
  bestValuePick: string | null;
  metricLabel?: string | null;
  lowestPriceObserved: string | null;
  highestPriceObserved: string | null;
  priceDifferenceSummary: string | null;
  duplicatesRemovedCount: number | null;
  rankingMethodology: string | null;
}

export interface ApplicationReport {
  selectedOpportunity: string | null;
  selectedUrl: string | null;
  extractedRequirements: string[] | null;
  formFillingStatus: string | null;
  approvalStatus: string | null;
  submissionConfirmation: string | null;
}

export interface ExtractedData {
  resultMode?: "comparison" | "application" | "general" | null;
  summary: string;
  optionColumnLabel?: string | null;
  comparisonColumns?: ComparisonColumn[] | null;
  items: ExtractedItem[];
  totalFound: number;
  comparisonMetrics?: ComparisonMetrics | null;
  applicationReport?: ApplicationReport | null;
  unavailableOrUnverifiedNotes?: string[] | null;
  confidenceNote: string;
}

export interface PendingApproval {
  approvalKind?: "select_option" | "provide_details" | "confirm_action";
  action: {
    tool: string;
    args: Record<string, unknown>;
  };
  candidateOptions?: CandidateOption[];
  missingFields?: MissingField[];
  selectedOption?: CandidateOption | null;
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

export interface TaskProgress {
  phase: string;
  currentStepIndex: number;
  totalSteps: number;
  completedSteps: number;
  currentStepLabel: string | null;
  currentUrl: string | null;
  cycle: number;
  maxCycles: number;
  completedSources: number;
  failedSources: number;
  partialItemsCount: number;
  updatedAt?: string;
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
  progress?: TaskProgress | null;
  logs?: TaskLog[];
  logsCount?: number;
  pendingApproval?: PendingApproval | null;
  result?: {
    status:
      | "completed"
      | "failed"
      | "paused"
      | "stopped"
      | "pending_form_approval"
      | "awaiting_approval"
      | "running";
    summary: string;
    totalCycles: number;
    recoveryAttempts?: number;
    cyclesCount?: number;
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
  selectedOption?: CandidateOption | null;
  providedFields?: Record<string, string> | null;
  uploadedDocuments?: Record<string, SavedDocumentRef> | null;
}

export interface VoiceInterpretPayload {
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
  languageHint?: string;
}

export interface VoiceInterpretResponse {
  success: boolean;
  interpretation: VoiceInputMetadata & {
    model?: string;
  };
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

export interface TaskControlResponse {
  success: boolean;
  pending?: boolean;
  message: string;
  task: Task;
}

export type BrowserPreviewState =
  | "idle"
  | "connecting"
  | "launching"
  | "streaming"
  | "paused"
  | "reconnecting"
  | "completed"
  | "stopped"
  | "failed"
  | "disconnected"
  | "error";

export interface BrowserPreviewFrame {
  mimeType: string;
  data: string;
  width: number;
  height: number;
  timestamp: string;
}

export interface ElementHighlightBox {
  target: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PreviewTokenResponse {
  success: boolean;
  taskId: string;
  sessionId: string;
  token: string;
  state: BrowserPreviewState;
  wsPath: string;
}

export interface PreviewSnapshotResponse {
  success: boolean;
  taskId: string;
  sessionId: string;
  state: BrowserPreviewState;
  pauseType?: "user" | "hitl" | null;
  url: string;
  title: string;
  reason: string | null;
  message: string;
  frame: BrowserPreviewFrame | null;
}

export type PreviewWsMessage =
  | {
      type: "status";
      taskId: string;
      sessionId: string;
      state: BrowserPreviewState;
      pauseType?: "user" | "hitl" | null;
      url: string;
      title: string;
      reason: string | null;
      message: string;
      timestamp: string;
    }
  | {
      type: "frame";
      taskId: string;
      sessionId: string;
      url: string;
      title: string;
      state: BrowserPreviewState;
      frame: BrowserPreviewFrame;
    }
  | {
      type: "highlight";
      taskId: string;
      sessionId: string;
      action: string | null;
      highlights: ElementHighlightBox[];
      viewport: { width: number; height: number };
    };

export type NotificationType =
  | "running"
  | "completed"
  | "failed"
  | "approval_required"
  | "paused"
  | "resumed"
  | "stopped";

export interface AppNotification {
  id: string;
  dedupeKey: string;
  type: NotificationType;
  title: string;
  message: string;
  taskId: string;
  instruction: string;
  timestamp: string;
  read: boolean;
}