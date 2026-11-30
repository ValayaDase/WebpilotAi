"use client";

import { memo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Pause,
  Play,
  Square,
  X,
} from "lucide-react";
import type { Task } from "@/types/task";
import { LiveBrowserPreview } from "./LiveBrowserPreview";
import {
  ApprovalResolveExtras,
  ExtractedResultsBlock,
  TaskApprovalBanner,
} from "./TaskResultBlocks";
import {
  ACTIVE_TASK_STATUSES,
  APPROVAL_TASK_STATUSES,
  RUNNING_TASK_STATUSES,
  STATUS_BADGE_STYLES,
  formatTaskDate,
  getFriendlyStatusLabel,
  getTaskProgressStats,
  getTaskShortTitle,
} from "./taskUiHelpers";

interface ActiveTaskSectionProps {
  task: Task | null;
  isStartingExecution?: boolean;
  isControlBusy?: boolean;
  showLivePreview: boolean;
  onToggleLivePreview: () => void;
  onOpenDetails: (taskId: string) => void;
  onDismissCompleted?: () => void;
  onPauseTask: (taskId: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onStopTask: (taskId: string) => Promise<void>;
  onResolveApproval: (
    taskId: string,
    approved: boolean,
    extras?: ApprovalResolveExtras
  ) => Promise<void>;
}

export const ActiveTaskSection = memo(function ActiveTaskSection({
  task,
  isStartingExecution = false,
  isControlBusy = false,
  showLivePreview,
  onToggleLivePreview,
  onOpenDetails,
  onDismissCompleted,
  onPauseTask,
  onResumeTask,
  onStopTask,
  onResolveApproval,
}: ActiveTaskSectionProps) {
  const [controlAction, setControlAction] = useState<
    "pause" | "resume" | "stop" | null
  >(null);
  const [controlError, setControlError] = useState<string | null>(null);

  if (!task) {
    return null;
  }

  const isRunning =
    isStartingExecution || RUNNING_TASK_STATUSES.has(task.status);
  const isPaused = task.status === "paused";
  const isAwaitingApproval = APPROVAL_TASK_STATUSES.has(task.status);
  const isActive = ACTIVE_TASK_STATUSES.has(task.status);
  const isCompleted = task.status === "completed";
  const isTerminal =
    task.status === "completed" ||
    task.status === "failed" ||
    task.status === "stopped";
  const progressStats = getTaskProgressStats(task);
  const currentStepLabel =
    task.progress?.currentStepLabel ||
    (isAwaitingApproval
      ? "Waiting for your approval before moving forward."
      : isPaused
        ? "Task is paused. Click Resume when you are ready."
        : isStartingExecution
          ? "Opening the browser for you..."
          : isRunning
            ? "Working through your steps..."
            : null);

  const statusBadgeStyle =
    STATUS_BADGE_STYLES[task.status] ?? STATUS_BADGE_STYLES.pending;
  const recentLogs = (task.logs ?? []).slice(-6);
  const canPause = task.status === "running" || task.status === "planning";
  const canResume = task.status === "paused";
  const canStop =
    task.status === "running" ||
    task.status === "planning" ||
    task.status === "paused" ||
    isAwaitingApproval;
  const controlsDisabled = isControlBusy || controlAction !== null;

  const runControlAction = async (
    action: "pause" | "resume" | "stop",
    handler: (taskId: string) => Promise<void>
  ) => {
    if (controlsDisabled) return;
    setControlAction(action);
    setControlError(null);
    try {
      await handler(task.id);
    } catch (err) {
      setControlError(
        err instanceof Error ? err.message : `Could not ${action} task.`
      );
    } finally {
      setControlAction(null);
    }
  };

  return (
    <section
      aria-label="Current task monitor"
      data-active-task-id={task.id}
      className="wp-surface wp-animate-enter overflow-hidden rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-4 border-b border-[#E7D6C2] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5B3520] to-[#7D4B2B] px-3 py-1 text-[11px] font-semibold text-[#FDFBF8]">
              {isRunning ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : isCompleted ? (
                <CheckCircle2 className="h-3 w-3 text-[#C5E9BE]" />
              ) : (
                <Activity className="h-3 w-3" />
              )}
              <span>{isActive ? "Active Task" : "Latest Run"}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-semibold ${statusBadgeStyle}`}
            >
              {isRunning && (
                <span className="h-2 w-2 rounded-full bg-current animate-pulse" />
              )}
              {getFriendlyStatusLabel(task.status)}
            </span>

            <span className="text-[11.5px] text-[#8A6D57]">
              Started {formatTaskDate(task.createdAt)}
            </span>
          </div>

          <h2 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[#2D1A10]">
            {getTaskShortTitle(task)}
          </h2>
          {currentStepLabel && (
            <p className="text-[13px] font-medium text-[#6F523D]">
              {currentStepLabel}
            </p>
          )}
        </div>

        {/* Control Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canPause && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => void runControlAction("pause", onPauseTask)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFB989] bg-[#FBEBD6] px-4 py-2 text-[12.5px] font-semibold text-[#7A4414] hover:bg-[#F5DCBA] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {controlAction === "pause" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
              <span>{controlAction === "pause" ? "Pausing..." : "Pause"}</span>
            </button>
          )}

          {canResume && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => void runControlAction("resume", onResumeTask)}
              className="wp-btn-brown inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-4 py-2 text-[12.5px] font-semibold text-[#FDFBF8] shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {controlAction === "resume" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {controlAction === "resume" ? "Resuming..." : "Resume"}
              </span>
            </button>
          )}

          {canStop && (
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => void runControlAction("stop", onStopTask)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B0A8] bg-[#FBE5E2] px-4 py-2 text-[12.5px] font-semibold text-[#8E2B22] hover:bg-[#F6D3CD] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {controlAction === "stop" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3 w-3 fill-current" />
              )}
              <span>{controlAction === "stop" ? "Stopping..." : "Stop"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleLivePreview}
            className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[12.5px] font-semibold text-[#4A2B18] cursor-pointer"
          >
            {showLivePreview ? (
              <>
                <EyeOff className="h-3.5 w-3.5 text-[#7A4B2A]" />
                <span>Hide Browser</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 text-[#7A4B2A]" />
                <span>Watch Browser</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenDetails(task.id)}
            className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[12.5px] font-semibold text-[#4A2B18] cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[#7A4B2A]" />
            <span>Full Details</span>
          </button>

          {isTerminal && onDismissCompleted && (
            <button
              type="button"
              onClick={onDismissCompleted}
              aria-label="Hide finished task"
              title="Clear from top panel"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E0CBB2] bg-[#F5ECDF] text-[#7A5C47] hover:bg-[#EBD9C3] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Control Error */}
      {controlError && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-[#E5B0A8] bg-[#FBE5E2] px-4 py-2.5 text-[12.5px] text-[#8E2B22]">
          <span>{controlError}</span>
          <button
            type="button"
            onClick={() => setControlError(null)}
            aria-label="Close warning"
            className="rounded-full p-1 hover:bg-[#F3CFC9] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Smooth Progress Bar */}
      <div className="mt-4 rounded-2xl bg-[#F8EFE3] border border-[#E8D7C3] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <span className="font-semibold text-[#4A2B18]">
            {progressStats.totalCount > 0
              ? `Step ${progressStats.completedCount} of ${progressStats.totalCount}`
              : task.progress?.cycle
                ? `Action cycle ${task.progress.cycle}${
                    task.progress.maxCycles ? ` of ${task.progress.maxCycles}` : ""
                  }`
                : "Getting ready"}
          </span>
          <span className="font-bold text-[#6B3E23]">
            {progressStats.percentage}%
          </span>
        </div>

        <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-[#E9D7C0]">
          <div
            style={{ width: `${Math.max(4, progressStats.percentage)}%` }}
            className={`relative h-full rounded-full transition-all duration-500 ${
              task.status === "failed"
                ? "bg-[#C55B4E]"
                : task.status === "completed"
                  ? "bg-gradient-to-r from-[#3D7D4E] to-[#529963]"
                  : isRunning
                    ? "wp-progress-shimmer bg-gradient-to-r from-[#8E5731] via-[#B87E4E] to-[#6B3E23]"
                    : "bg-[#9E6B43]"
            }`}
          />
        </div>
      </div>

      {/* Human Approval Prompt */}
      {isAwaitingApproval && task.pendingApproval && (
        <div className="mt-5">
          <TaskApprovalBanner
            task={task}
            isBusy={controlsDisabled}
            onResolveApproval={onResolveApproval}
          />
        </div>
      )}

      {/* Live Browser Window */}
      {showLivePreview && (
        <div className="mt-5">
          <LiveBrowserPreview
            task={task}
            isStartingExecution={isStartingExecution}
            isControlBusy={isControlBusy}
            onPauseTask={onPauseTask}
            onResumeTask={onResumeTask}
            onStopTask={onStopTask}
            onClose={onToggleLivePreview}
          />
        </div>
      )}

      {/* Friendly Live Steps Log */}
      {recentLogs.length > 0 && (
        <div className="mt-5 rounded-3xl bg-[#F8EFE3] border border-[#E7D5C0] p-4">
          <p className="text-[12.5px] font-bold text-[#4A2B18]">
            What WebPilot just did
          </p>
          <ul className="mt-2.5 space-y-2">
            {recentLogs.map((log, idx) => (
              <li
                key={`${log.timestamp}-${idx}`}
                className="flex items-start justify-between gap-3 rounded-2xl bg-[#FDFBF8] border border-[#ECDDCC] px-3.5 py-2 text-[12.5px] text-[#3B2315]"
              >
                <span className="min-w-0 leading-relaxed">{log.message}</span>
                <span className="shrink-0 text-[11px] text-[#8A6D57]">
                  {formatTaskDate(log.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Error Message */}
      {task.error && (
        <div className="mt-5 rounded-3xl border border-[#E5B0A8] bg-[#FBE5E2] p-4 text-[13px] text-[#8E2B22]">
          <p className="font-bold">Something got in the way</p>
          <p className="mt-1">{task.error}</p>
        </div>
      )}

      {/* Extracted Results */}
      {task.result?.extractedData && (
        <div className="mt-5">
          <ExtractedResultsBlock task={task} compact />
        </div>
      )}
    </section>
  );
});
