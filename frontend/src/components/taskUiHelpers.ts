import { Task, TaskStatus } from "@/types/task";

export const ACTIVE_TASK_STATUSES = new Set<TaskStatus>([
  "planning",
  "planned",
  "running",
  "paused",
  "pending_form_approval",
  "awaiting_approval",
]);

export const RUNNING_TASK_STATUSES = new Set<TaskStatus>([
  "planning",
  "running",
]);

export const APPROVAL_TASK_STATUSES = new Set<TaskStatus>([
  "pending_form_approval",
  "awaiting_approval",
]);

export const FRIENDLY_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: "Ready",
  planning: "Making plan",
  planned: "Plan ready",
  running: "Working",
  paused: "Paused",
  pending_form_approval: "Needs approval",
  awaiting_approval: "Needs approval",
  completed: "Done",
  stopped: "Stopped",
  failed: "Couldn't finish",
};

export function getFriendlyStatusLabel(status: TaskStatus): string {
  return FRIENDLY_STATUS_LABELS[status] ?? status.replaceAll("_", " ");
}

export const STATUS_BADGE_STYLES: Record<TaskStatus, string> = {
  pending: "bg-[#F3E8D9] text-[#5B3B25] border-[#DFC8AD]",
  planning: "bg-[#F5E6D3] text-[#7A4420] border-[#D9B186]",
  planned: "bg-[#EFE5D8] text-[#583924] border-[#D5BEA4]",
  running: "bg-[#8E5731] text-[#FDFBF8] border-[#6B3E23]",
  paused: "bg-[#FBEAD2] text-[#8A4D16] border-[#E7C08E]",
  pending_form_approval: "bg-[#F8DEC7] text-[#8D3816] border-[#E0A77E]",
  awaiting_approval: "bg-[#F8DEC7] text-[#8D3816] border-[#E0A77E]",
  completed: "bg-[#E6EFE4] text-[#285A34] border-[#BAD2B5]",
  stopped: "bg-[#EDE5DD] text-[#695244] border-[#D6C6B6]",
  failed: "bg-[#FBE5E2] text-[#9A2F26] border-[#E8B3AC]",
};

export const VERIFICATION_BADGE_STYLES: Record<string, string> = {
  verified: "bg-[#E6EFE4] text-[#285A34] border-[#BAD2B5]",
  unavailable: "bg-[#FBE5E2] text-[#9A2F26] border-[#E8B3AC]",
  outdated: "bg-[#FBEAD2] text-[#8A4D16] border-[#E7C08E]",
  unverified: "bg-[#F3E8D9] text-[#6E513C] border-[#DFC8AD]",
};

export function formatTaskDate(isoString?: string): string {
  if (!isoString) return "Just now";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getTaskShortTitle(task: Task): string {
  const goal = task.understanding?.goal?.trim();
  if (goal && goal.length <= 72) return goal;
  const text = task.instruction ?? "";
  if (text.length <= 72) return text;
  return `${text.slice(0, 69)}...`;
}

export function getTaskProgressStats(task: Task): {
  completedCount: number;
  totalCount: number;
  completedSteps: number;
  totalSteps: number;
  percentage: number;
  stepLabel: string;
} {
  const planSteps = task.plan?.steps ?? [];
  const totalCount =
    task.progress?.totalSteps && task.progress.totalSteps > 0
      ? task.progress.totalSteps
      : planSteps.length;

  const progressCompleted = task.progress?.completedSteps ?? 0;
  const completedCount =
    task.status === "completed" && totalCount > 0
      ? totalCount
      : Math.min(totalCount || progressCompleted, progressCompleted);

  const stepLabel =
    task.progress?.currentStepLabel ||
    (task.status === "completed"
      ? "All steps finished"
      : task.status === "running"
        ? "Working in browser"
        : getFriendlyStatusLabel(task.status));

  if (task.status === "completed") {
    const finalTotal = Math.max(totalCount, completedCount);
    return {
      completedCount,
      totalCount: finalTotal,
      completedSteps: completedCount,
      totalSteps: finalTotal,
      percentage: 100,
      stepLabel,
    };
  }

  if (totalCount <= 0) {
    return {
      completedCount: 0,
      totalCount: 0,
      completedSteps: 0,
      totalSteps: 0,
      percentage:
        task.status === "running"
          ? 24
          : task.status === "planning"
            ? 15
            : 0,
      stepLabel,
    };
  }

  const percentage = Math.min(
    100,
    Math.max(0, Math.round((completedCount / totalCount) * 100))
  );
  return {
    completedCount,
    totalCount,
    completedSteps: completedCount,
    totalSteps: totalCount,
    percentage,
    stepLabel,
  };
}
