import type {
  ApiErrorResponse,
  CreateTaskPayload,
  CreateTaskResponse,
  GetTasksResponse,
  HealthResponse,
} from "@/types/task";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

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

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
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

export function fetchTasks(): Promise<GetTasksResponse> {
  return apiRequest<GetTasksResponse>("/api/tasks", {
    method: "GET",
    cache: "no-store",
  });
}

