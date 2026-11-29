"use client";

import { memo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Square,
  X,
} from "lucide-react";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import type { Task } from "@/types/task";
import { LiveBrowserPreview } from "./LiveBrowserPreview";
import {
  ExtractedResultsBlock,
  TaskApprovalBanner,
  type ApprovalResolveExtras,
} from "./TaskResultBlocks";
import {
  STATUS_BADGE_STYLES,
  formatTaskDate,
  getTaskProgressStats,
  getTaskShortTitle,
} from "./taskUiHelpers";

interface ActiveTaskSectionProps {
  task: Task;
  isStartingExecution?: boolean;
  isControlBusy?: boolean;
  showLivePreview: boolean;
  onToggleLivePreview: () => void;
  onOpenDetails: (
    taskId: string,
    initialTab?:
      | "overview"
      | "steps"
      | "preview"
      | "logs"
      | "results"
      | "approval"
  ) => void;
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
  const [busyControl, setBusyControl] = useState<
    "pause" | "resume" | "stop" | null
  >(null);
  const [controlError, setControlError] = useState<string | null>(null);

  const stats = getTaskProgressStats(task);
  const badgeStyle =
    STATUS_BADGE_STYLES[task.status] ?? STATUS_BADGE_STYLES.pending;
  const recentLogs = (task.logs ?? []).slice(-3);
  const isTerminal =
    task.status === "completed" ||
    task.status === "failed" ||
    task.status === "stopped";
  const canPause = task.status === "running" || task.status === "planning";
  const canResume = task.status === "paused";
  const canStop =
    task.status === "running" ||
    task.status === "planning" ||
    task.status === "paused" ||
    task.status === "pending_form_approval" ||
    task.status === "awaiting_approval";

  const triggerControl = async (
    action: "pause" | "resume" | "stop",
    fn: (id: string) => Promise<void>
  ) => {
    if (isControlBusy || busyControl !== null) return;
    setBusyControl(action);
    setControlError(null);
    try {
      await fn(task.id);
    } catch (err) {
      setControlError(
        err instanceof Error ? err.message : `Failed to ${action} task.`
      );
    } finally {
      setBusyControl(null);
    }
  };

  return (
    <section
      aria-label="Active task monitor"
      data-active-task-id={task.id}
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              task.status === "running" || task.status === "planning"
                ? "animate-pulse bg-amber-400"
                : task.status === "completed"
                ? "bg-emerald-400"
                : task.status === "failed"
                ? "bg-red-400"
                : "bg-orange-400"
            }`}
          />
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[#FAF8F5] drop-shadow-xs">
            Active Task
          </h3>
        </div>
        {isTerminal && onDismissCompleted && (
          <button
            type="button"
            onClick={onDismissCompleted}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#DFCBB8] transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            <span>Hide banner</span>
          </button>
        )}
      </div>

      <GlassPanel
        variant="panel"
        preset="standard"
        lens={false}
        className="rounded-2xl border border-amber-400/35 bg-[#160A07]/54 p-4 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-md sm:p-5"
      >
        <div className="space-y-4">
          {/* Header Row */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${badgeStyle}`}
                >
                  {task.status.replaceAll("_", " ")}
                </span>
                <span className="font-mono text-[11px] text-[#DFCBB8]">
                  {task.id}
                </span>
                <span className="text-[11px] text-[#DFCBB8]">
                  {formatTaskDate(task.createdAt)}
                </span>
              </div>
              <h4 className="text-sm font-semibold leading-snug text-[#FAF5F0] sm:text-base">
                {getTaskShortTitle(task)}
              </h4>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#F5E6D8]">
                <span className="inline-flex items-center gap-1.5">
                  {(task.status === "running" || task.status === "planning") && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                  )}
                  {task.status === "completed" && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                  <span>{stats.stepLabel}</span>
                </span>

                {stats.currentUrl && stats.currentUrl !== "about:blank" && (
                  <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-white/20 bg-black/30 px-2.5 py-0.5 font-mono text-[11px] text-amber-200">
                    <Globe className="h-3 w-3 shrink-0" />
                    <span className="max-w-[260px] truncate">
                      {stats.currentUrl}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* State-aware Controls */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {canPause && (
                <GlassButton
                  type="button"
                  size="sm"
                  variant="soft"
                  lens={false}
                  disabled={isControlBusy || busyControl !== null}
                  onClick={() => void triggerControl("pause", onPauseTask)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold !text-amber-100"
                >
                  {busyControl === "pause" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" />
                  )}
                  <span>{busyControl === "pause" ? "Pausing..." : "Pause"}</span>
                </GlassButton>
              )}

              {canResume && (
                <GlassButton
                  type="button"
                  size="sm"
                  variant="prominent"
                  lens={false}
                  disabled={isControlBusy || busyControl !== null}
                  onClick={() => void triggerControl("resume", onResumeTask)}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {busyControl === "resume" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {busyControl === "resume" ? "Resuming..." : "Resume"}
                  </span>
                </GlassButton>
              )}

              {canStop && (
                <GlassButton
                  type="button"
                  size="sm"
                  variant="soft"
                  lens={false}
                  disabled={isControlBusy || busyControl !== null}
                  onClick={() => void triggerControl("stop", onStopTask)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/45 bg-red-500/20 px-3 py-1.5 text-xs font-semibold !text-red-100"
                >
                  {busyControl === "stop" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3 w-3 fill-current" />
                  )}
                  <span>{busyControl === "stop" ? "Stopping..." : "Stop"}</span>
                </GlassButton>
              )}

              <GlassButton
                type="button"
                size="sm"
                variant="soft"
                lens={false}
                onClick={onToggleLivePreview}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/22 bg-white/[0.1] px-3 py-1.5 text-xs font-medium !text-[#FAF5F0]"
              >
                {showLivePreview ? (
                  <EyeOff className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <Eye className="h-3.5 w-3.5 text-amber-300" />
                )}
                <span>{showLivePreview ? "Hide Preview" : "Live Preview"}</span>
              </GlassButton>

              <GlassButton
                type="button"
                size="sm"
                variant={isTerminal ? "prominent" : "soft"}
                lens={false}
                onClick={() =>
                  onOpenDetails(task.id, isTerminal ? "results" : "overview")
                }
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  isTerminal
                    ? "text-white"
                    : "border border-amber-400/45 bg-white/[0.12] !text-[#FAF5F0]"
                }`}
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>View Details</span>
              </GlassButton>
            </div>
          </div>

          {controlError && (
            <div className="rounded-xl border border-red-400/45 bg-red-950/60 px-3 py-2 text-xs text-red-100">
              {controlError}
            </div>
          )}

          {/* Real Progress Telemetry Bar */}
          <div className="space-y-1.5 rounded-xl border border-white/15 bg-black/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-[#F5E6D8]">
                {stats.totalSteps > 0
                  ? `Step ${stats.completedSteps} of ${stats.totalSteps}`
                  : stats.indeterminate
                  ? "Planning execution steps..."
                  : "Execution status"}
                {stats.completedSources > 0
                  ? ` · ${stats.completedSources} verified source(s)`
                  : ""}
                {stats.failedSources > 0
                  ? ` · ${stats.failedSources} skipped/unavailable`
                  : ""}
              </span>
              {stats.percent !== null && (
                <span className="font-mono font-semibold text-amber-300">
                  {stats.percent}%
                </span>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              {stats.indeterminate ? (
                <div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-orange-500 to-amber-400" />
              ) : (
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    task.status === "failed"
                      ? "bg-red-500"
                      : task.status === "completed"
                      ? "bg-emerald-400"
                      : "bg-gradient-to-r from-orange-500 to-amber-400"
                  }`}
                  style={{ width: `${Math.max(4, stats.percent ?? 8)}%` }}
                />
              )}
            </div>
          </div>

          {/* Prominent HITL Approval Banner directly on Active Task */}
          <TaskApprovalBanner
            task={task}
            isBusy={isControlBusy}
            onResolveApproval={onResolveApproval}
          />

          {/* Responsive Active Workspace Split: Live Browser Preview + Recent Activity / Live Results */}
          <div
            className={`grid grid-cols-1 gap-4 ${
              showLivePreview ? "xl:grid-cols-12" : ""
            }`}
          >
            {showLivePreview && (
              <div className="xl:col-span-7">
                <LiveBrowserPreview
                  key={task.id}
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

            <div
              className={`space-y-3 ${showLivePreview ? "xl:col-span-5" : ""}`}
            >
              {/* Compact Recent Activity */}
              <div className="rounded-xl border border-white/15 bg-black/30 p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F4D6BC]">
                    <Activity className="h-3.5 w-3.5 text-amber-300" />
                    <span>Recent Activity</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenDetails(task.id, "logs")}
                    className="text-[11px] font-medium text-amber-300 hover:underline"
                  >
                    Full logs ({task.logsCount ?? task.logs?.length ?? 0})
                  </button>
                </div>
                {recentLogs.length === 0 ? (
                  <p className="text-xs text-[#DFCBB8]">
                    Waiting for initial agent action...
                  </p>
                ) : (
                  <ul className="space-y-1.5 font-mono text-[11px] text-[#DFCBB8]">
                    {recentLogs.map((log, idx) => (
                      <li
                        key={`${log.timestamp}-${idx}`}
                        className="line-clamp-2 border-l-2 border-amber-400/50 pl-2 text-[#FAF5F0]"
                      >
                        {log.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Progressive / Completed Result Snapshot */}
              {(task.result?.extractedData ||
                task.result?.summary ||
                task.error) && (
                <div className="rounded-xl border border-white/15 bg-black/30 p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4D6BC]">
                      {task.status === "completed"
                        ? "Execution Result"
                        : "Progressive Results"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenDetails(task.id, "results")}
                      className="text-[11px] font-medium text-amber-300 hover:underline"
                    >
                      Open full results →
                    </button>
                  </div>
                  {task.error ? (
                    <p className="rounded-lg border border-red-400/45 bg-red-950/55 px-3 py-2 text-xs text-red-100">
                      {task.error}
                    </p>
                  ) : (
                    <ExtractedResultsBlock task={task} compact />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </GlassPanel>
    </section>
  );
});
