import type { Task, TaskStatus } from "@/types/task";

export const ACTIVE_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  "pending",
  "planning",
  "planned",
  "running",
  "paused",
  "pending_form_approval",
  "awaiting_approval",
]);

export const RUNNING_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  "pending",
  "planning",
  "planned",
  "running",
]);

export const APPROVAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  "pending_form_approval",
  "awaiting_approval",
]);

export const STATUS_BADGE_STYLES: Record<TaskStatus, string> = {
  pending: "border-amber-300/35 bg-white/[0.1] text-[#FAF5F0]",
  planning: "border-amber-400/45 bg-amber-500/20 text-amber-100",
  planned: "border-sky-400/40 bg-sky-500/20 text-sky-100",
  running: "border-amber-400/50 bg-amber-500/25 text-amber-100",
  paused: "border-amber-400/50 bg-amber-500/25 text-amber-100",
  pending_form_approval:
    "border-orange-400/50 bg-orange-500/25 text-orange-100",
  awaiting_approval: "border-orange-400/50 bg-orange-500/25 text-orange-100",
  completed: "border-emerald-400/45 bg-emerald-500/20 text-emerald-100",
  stopped: "border-white/25 bg-white/[0.1] text-[#DFCBB8]",
  failed: "border-red-400/45 bg-red-500/20 text-red-100",
};

export const VERIFICATION_BADGE_STYLES: Record<
  "verified" | "unavailable" | "outdated" | "unverified",
  string
> = {
  verified: "border-emerald-400/45 bg-emerald-500/20 text-emerald-100",
  unavailable: "border-red-400/45 bg-red-500/20 text-red-100",
  outdated: "border-amber-400/45 bg-amber-500/20 text-amber-100",
  unverified: "border-white/25 bg-white/[0.1] text-[#FAF5F0]",
};

export function formatTaskDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function getTaskShortTitle(task: Task): string {
  const goal = task.understanding?.goal?.trim();
  const base = goal || task.instruction.trim();
  if (base.length <= 76) return base;
  return `${base.slice(0, 73)}...`;
}

export interface ComputedTaskProgress {
  completedSteps: number;
  totalSteps: number;
  percent: number | null;
  indeterminate: boolean;
  stepLabel: string;
  currentUrl: string | null;
  completedSources: number;
  failedSources: number;
}

export function getTaskProgressStats(task: Task): ComputedTaskProgress {
  const p = task.progress ?? null;
  const planStepsCount = Array.isArray(task.plan?.steps)
    ? task.plan.steps.length
    : 0;
  const totalSteps =
    p?.totalSteps && p.totalSteps > 0 ? p.totalSteps : planStepsCount;
  const cyclesCompleted =
    task.result?.totalCycles ??
    (Array.isArray(task.result?.cycles) ? task.result.cycles.length : 0);

  let completedSteps = p?.completedSteps ?? cyclesCompleted;
  if (task.status === "completed" && totalSteps > 0) {
    completedSteps = totalSteps;
  } else if (totalSteps > 0) {
    completedSteps = Math.min(totalSteps, Math.max(0, completedSteps));
  }

  const latestLogMsg =
    Array.isArray(task.logs) && task.logs.length > 0
      ? task.logs[task.logs.length - 1]?.message
      : null;

  const stepLabel =
    p?.currentStepLabel ||
    (task.status === "planning"
      ? "Analyzing instruction & designing execution plan..."
      : task.status === "completed"
      ? "Task completed and verified."
      : task.status === "pending_form_approval" ||
        task.status === "awaiting_approval"
      ? task.pendingApproval?.reason || "Waiting for human approval."
      : task.status === "paused"
      ? "Paused safely with active browser session preserved."
      : task.status === "stopped"
      ? "Stopped by user."
      : task.status === "failed"
      ? task.error || "Execution failed."
      : latestLogMsg || "Initializing browser runtime...");

  const percent =
    totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : null;
  const indeterminate =
    (task.status === "planning" || task.status === "pending") && percent === null;

  return {
    completedSteps,
    totalSteps,
    percent,
    indeterminate,
    stepLabel,
    currentUrl: p?.currentUrl ?? null,
    completedSources: p?.completedSources ?? 0,
    failedSources: p?.failedSources ?? 0,
  };
}
