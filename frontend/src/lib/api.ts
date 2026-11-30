import type {
  ApiErrorResponse,
  ApprovalPayload,
  AuthResponse,
  AuthUser,
  CreateSchedulePayload,
  CreateScheduleResponse,
  CreateTaskPayload,
  CreateTaskResponse,
  GetTasksResponse,
  HealthResponse,
  PreviewSnapshotResponse,
  PreviewTokenResponse,
  SavedDocumentRef,
  SavedUserProfile,
  ScheduleRunResponse,
  SchedulesResponse,
  Task,
  TaskActionResponse,
  TaskControlResponse,
  VoiceInterpretPayload,
  VoiceInterpretResponse,
} from "@/types/task";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

const AUTH_TOKEN_KEY = "webpilot_auth_token";

export function getStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredAuthToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function apiRequest<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  const token = getStoredAuthToken();

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options?.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Unable to reach WebPilot backend. Please verify the server is running.",
      0
    );
  }

  let data: T | ApiErrorResponse | null = null;
  try {
    data = (await response.json()) as T | ApiErrorResponse;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const isPreviewSnapshotEndpoint = endpoint.includes("/preview-snapshot");
    if (
      response.status === 401 &&
      !endpoint.startsWith("/api/auth/") &&
      !isPreviewSnapshotEndpoint
    ) {
      clearStoredAuthToken();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("webpilot-auth-expired"));
      }
    }
    const errorMessage =
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof data.message === "string"
        ? data.message
        : `Request failed with status ${response.status}.`;
    throw new ApiError(errorMessage, response.status);
  }

  if (!data) {
    throw new ApiError("Unexpected empty response from server.", response.status);
  }

  return data as T;
}

export async function registerUser(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setStoredAuthToken(res.token);
  return res;
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await apiRequest<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  setStoredAuthToken(res.token);
  return res;
}

export function fetchCurrentUser(): Promise<{ success: boolean; user: AuthUser }> {
  return apiRequest<{ success: boolean; user: AuthUser }>("/api/auth/me", {
    method: "GET",
    cache: "no-store",
  });
}

export function updateUserProfile(
  profile: Partial<SavedUserProfile>
): Promise<{ success: boolean; message: string; user: AuthUser }> {
  return apiRequest<{ success: boolean; message: string; user: AuthUser }>(
    "/api/auth/profile",
    {
      method: "PUT",
      body: JSON.stringify(profile),
    }
  );
}

export function uploadUserDocument(payload: {
  fileName: string;
  mimeType: string;
  dataBase64: string;
  saveToProfile?: boolean;
}): Promise<{
  success: boolean;
  message: string;
  document: SavedDocumentRef;
  user: AuthUser;
}> {
  return apiRequest<{
    success: boolean;
    message: string;
    document: SavedDocumentRef;
    user: AuthUser;
  }>("/api/auth/documents", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logoutUser(): void {
  clearStoredAuthToken();
}

export function checkBackendHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/api/health", {
    method: "GET",
    cache: "no-store",
  });
}

export function submitTask(
  payload: CreateTaskPayload
): Promise<CreateTaskResponse> {
  return apiRequest<CreateTaskResponse>("/api/tasks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchTasks(options?: {
  view?: "summary" | "full";
  status?: string;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<GetTasksResponse> {
  const params = new URLSearchParams();
  if (options?.view) params.set("view", options.view);
  if (options?.status) params.set("status", options.status);
  if (options?.q) params.set("q", options.q);
  if (options?.limit !== undefined) params.set("limit", String(options.limit));
  if (options?.offset !== undefined) params.set("offset", String(options.offset));
  const qs = params.toString();
  return apiRequest<GetTasksResponse>(`/api/tasks${qs ? `?${qs}` : ""}`, {
    method: "GET",
    cache: "no-store",
  });
}

export function fetchTaskById(
  taskId: string
): Promise<{ success: boolean; task: Task }> {
  return apiRequest<{ success: boolean; task: Task }>(`/api/tasks/${taskId}`, {
    method: "GET",
    cache: "no-store",
  });
}

export function orchestrateTask(taskId: string): Promise<TaskActionResponse> {
  return apiRequest<TaskActionResponse>(`/api/tasks/${taskId}/orchestrate`, {
    method: "POST",
  });
}

export function executeTask(
  taskId: string,
  headless = false,
  runAsync = false
): Promise<TaskActionResponse> {
  return apiRequest<TaskActionResponse>(`/api/tasks/${taskId}/execute`, {
    method: "POST",
    body: JSON.stringify({ headless, ...(runAsync ? { async: true } : {}) }),
  });
}

export function submitTaskApproval(
  taskId: string,
  payload: ApprovalPayload & { async?: boolean }
): Promise<TaskActionResponse> {
  return apiRequest<TaskActionResponse>(`/api/tasks/${taskId}/approval`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function pauseTask(taskId: string): Promise<TaskControlResponse> {
  return apiRequest<TaskControlResponse>(`/api/tasks/${taskId}/pause`, {
    method: "POST",
  });
}

export function resumeTask(
  taskId: string,
  headless = false,
  runAsync = false
): Promise<TaskControlResponse> {
  return apiRequest<TaskControlResponse>(`/api/tasks/${taskId}/resume`, {
    method: "POST",
    body: JSON.stringify({ headless, ...(runAsync ? { async: true } : {}) }),
  });
}

export function stopTask(taskId: string): Promise<TaskControlResponse> {
  return apiRequest<TaskControlResponse>(`/api/tasks/${taskId}/stop`, {
    method: "POST",
  });
}

export function interpretVoiceInput(
  payload: VoiceInterpretPayload
): Promise<VoiceInterpretResponse> {
  return apiRequest<VoiceInterpretResponse>("/api/tasks/voice/interpret", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchSchedules(): Promise<SchedulesResponse> {
  return apiRequest<SchedulesResponse>("/api/schedules", {
    method: "GET",
    cache: "no-store",
  });
}

export function createSchedule(
  payload: CreateSchedulePayload
): Promise<CreateScheduleResponse> {
  return apiRequest<CreateScheduleResponse>("/api/schedules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function toggleSchedule(
  jobId: string,
  enabled: boolean
): Promise<{ success: boolean; job: CreateScheduleResponse["job"] }> {
  return apiRequest(`/api/schedules/${jobId}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export function deleteSchedule(
  jobId: string
): Promise<{ success: boolean; message: string }> {
  return apiRequest(`/api/schedules/${jobId}`, {
    method: "DELETE",
  });
}

export function runScheduleNow(
  jobId: string,
  wait = false
): Promise<ScheduleRunResponse> {
  return apiRequest<ScheduleRunResponse>(`/api/schedules/${jobId}/run-now`, {
    method: "POST",
    body: JSON.stringify({ wait }),
  });
}

export function requestPreviewToken(
  taskId: string
): Promise<PreviewTokenResponse> {
  return apiRequest<PreviewTokenResponse>(`/api/tasks/${taskId}/preview-token`, {
    method: "POST",
  });
}

export function fetchPreviewSnapshot(
  taskId: string,
  token: string
): Promise<PreviewSnapshotResponse> {
  return apiRequest<PreviewSnapshotResponse>(
    `/api/tasks/${taskId}/preview-snapshot`,
    {
      method: "GET",
      cache: "no-store",
      headers: {
        "x-preview-token": token,
      },
    }
  );
}

export function getPreviewWebSocketUrl(taskId: string, token: string): string {
  const wsBase = API_BASE_URL.replace(/^http/i, "ws");
  const params = new URLSearchParams({ taskId, token });
  return `${wsBase}/ws/preview?${params.toString()}`;
}

