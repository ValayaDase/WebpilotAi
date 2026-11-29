"use client";

import { memo, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Globe,
  Info,
  ListOrdered,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  X,
} from "lucide-react";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import { fetchTaskById } from "@/lib/api";
import type { Task } from "@/types/task";
import { LiveBrowserPreview } from "./LiveBrowserPreview";
import {
  ActivityLogsBlock,
  ExecutionPlanBlock,
  ExtractedResultsBlock,
  TaskApprovalBanner,
  type ApprovalResolveExtras,
} from "./TaskResultBlocks";
import {
  APPROVAL_TASK_STATUSES,
  STATUS_BADGE_STYLES,
  formatTaskDate,
  getTaskProgressStats,
} from "./taskUiHelpers";

export type TaskDetailsTabId =
  | "overview"
  | "steps"
  | "preview"
  | "logs"
  | "results"
  | "approval";

const TABS: Array<{ id: TaskDetailsTabId; label: string; icon: typeof Info }> = [
  { id: "overview", label: "Overview", icon: Info },
  { id: "steps", label: "Execution Steps", icon: ListOrdered },
  { id: "preview", label: "Live Browser Preview", icon: Globe },
  { id: "logs", label: "Activity Logs", icon: Activity },
  { id: "results", label: "Extracted Results", icon: FileSpreadsheet },
  { id: "approval", label: "Approval Requests", icon: ShieldAlert },
];

interface TaskDetailsViewProps {
  task: Task;
  initialTab?: TaskDetailsTabId;
  isControlBusy?: boolean;
  onClose: () => void;
  onPauseTask: (taskId: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onStopTask: (taskId: string) => Promise<void>;
  onResolveApproval: (
    taskId: string,
    approved: boolean,
    extras?: ApprovalResolveExtras
  ) => Promise<void>;
  onTaskSynced?: (fullTask: Task) => void;
}

export const TaskDetailsView = memo(function TaskDetailsView({
  task,
  initialTab = "overview",
  isControlBusy = false,
  onClose,
  onPauseTask,
  onResumeTask,
  onStopTask,
  onResolveApproval,
  onTaskSynced,
}: TaskDetailsViewProps) {
  const [activeTab, setActiveTab] = useState<TaskDetailsTabId>(initialTab);
  const [fullTask, setFullTask] = useState<Task>(task);
  const [isLoadingFull, setIsLoadingFull] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, task.id]);

  useEffect(() => {
    setFullTask((prev) =>
      prev.id === task.id
        ? {
            ...task,
            logs:
              (task.logs?.length ?? 0) >= (prev.logs?.length ?? 0)
                ? task.logs
                : prev.logs,
            result: task.result
              ? {
                  ...task.result,
                  cycles:
                    (task.result.cycles?.length ?? 0) > 0
                      ? task.result.cycles
                      : prev.result?.cycles ?? [],
                }
              : prev.result,
          }
        : task
    );
  }, [task]);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingFull(true);
    void fetchTaskById(task.id)
      .then((res) => {
        if (cancelled) return;
        setFullTask(res.task);
        onTaskSynced?.(res.task);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingFull(false);
      });
    return () => {
      cancelled = true;
    };
  }, [task.id, onTaskSynced]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const refreshFullTask = () => {
    setIsLoadingFull(true);
    void fetchTaskById(task.id)
      .then((res) => {
        setFullTask(res.task);
        onTaskSynced?.(res.task);
      })
      .catch(() => {})
      .finally(() => setIsLoadingFull(false));
  };

  const badgeStyle =
    STATUS_BADGE_STYLES[fullTask.status] ?? STATUS_BADGE_STYLES.pending;
  const stats = getTaskProgressStats(fullTask);
  const hasApproval =
    APPROVAL_TASK_STATUSES.has(fullTask.status) ||
    Boolean(fullTask.pendingApproval);

  const canPause =
    fullTask.status === "running" || fullTask.status === "planning";
  const canResume = fullTask.status === "paused";
  const canStop =
    fullTask.status === "running" ||
    fullTask.status === "planning" ||
    fullTask.status === "paused" ||
    APPROVAL_TASK_STATUSES.has(fullTask.status);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Task details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#120704]/75 p-2 backdrop-blur-xs sm:p-4 lg:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <GlassPanel
        variant="panel"
        preset="standard"
        lens={false}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/22 bg-[#1A0B07]/96 p-0 text-[#FAF5F0] shadow-[0_28px_70px_-16px_rgba(0,0,0,0.85)]"
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/15 bg-black/30 px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${badgeStyle}`}
              >
                {fullTask.status.replaceAll("_", " ")}
              </span>
              <span className="font-mono text-[11px] text-[#DFCBB8]">
                {fullTask.id}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#DFCBB8]">
                <Clock className="h-3 w-3" />
                {formatTaskDate(fullTask.createdAt)}
              </span>
            </div>
            <p className="text-sm font-semibold leading-snug text-[#FAF5F0] sm:text-base">
              {fullTask.instruction}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canPause && (
              <GlassButton
                type="button"
                size="sm"
                variant="soft"
                lens={false}
                disabled={isControlBusy}
                onClick={() => void onPauseTask(fullTask.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold !text-amber-100"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </GlassButton>
            )}
            {canResume && (
              <GlassButton
                type="button"
                size="sm"
                variant="prominent"
                lens={false}
                disabled={isControlBusy}
                onClick={() => void onResumeTask(fullTask.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Resume</span>
              </GlassButton>
            )}
            {canStop && (
              <GlassButton
                type="button"
                size="sm"
                variant="soft"
                lens={false}
                disabled={isControlBusy}
                onClick={() => void onStopTask(fullTask.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-400/45 bg-red-500/20 px-2.5 py-1.5 text-xs font-semibold !text-red-100"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </GlassButton>
            )}
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              onClick={refreshFullTask}
              disabled={isLoadingFull}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.08] p-0 !text-[#FAF5F0]"
              aria-label="Refresh task details"
              title="Refresh details"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingFull ? "animate-spin" : ""}`}
              />
            </GlassButton>
            <GlassButton
              type="button"
              size="sm"
              variant="ghost"
              lens={false}
              onClick={onClose}
              aria-label="Close task details"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.08] p-0 !text-[#FAF5F0] hover:bg-white/[0.16]"
            >
              <X className="h-4 w-4" />
            </GlassButton>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/15 bg-black/25 px-4 py-2 sm:px-6">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const countBadge =
              tab.id === "results"
                ? fullTask.result?.extractedData?.items?.length ?? 0
                : tab.id === "logs"
                ? fullTask.logs?.length ?? 0
                : tab.id === "steps"
                ? fullTask.plan?.steps?.length ?? 0
                : tab.id === "approval" &&
                  APPROVAL_TASK_STATUSES.has(fullTask.status)
                ? 1
                : 0;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-amber-400/50 bg-amber-500/20 text-[#FAF5F0]"
                    : "border-transparent text-[#DFCBB8] hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-amber-300" : "text-[#DFCBB8]"
                  }`}
                />
                <span>{tab.label}</span>
                {countBadge > 0 && (
                  <span className="rounded-full bg-white/15 px-1.5 py-0.2 text-[10px] font-semibold text-[#FAF5F0]">
                    {countBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Panel Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {isLoadingFull && (fullTask.logs?.length ?? 0) === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#DFCBB8]">
              <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
              <span>Loading full task details...</span>
            </div>
          ) : null}

          {activeTab === "overview" && (
            <div className="space-y-4">
              {fullTask.error && (
                <div className="rounded-xl border border-red-400/45 bg-red-950/55 p-3.5 text-xs text-red-100">
                  <strong>Error:</strong> {fullTask.error}
                </div>
              )}

              <TaskApprovalBanner
                task={fullTask}
                isBusy={isControlBusy}
                onResolveApproval={onResolveApproval}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-white/16 bg-white/[0.05] p-3.5">
                  <p className="text-[11px] text-[#DFCBB8]">
                    Execution Progress
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#FAF5F0]">
                    {stats.totalSteps > 0
                      ? `${stats.completedSteps} / ${stats.totalSteps} steps`
                      : fullTask.status.replaceAll("_", " ")}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#DFCBB8]">
                    {stats.stepLabel}
                  </p>
                </div>

                <div className="rounded-xl border border-white/16 bg-white/[0.05] p-3.5">
                  <p className="text-[11px] text-[#DFCBB8]">Extracted Items</p>
                  <p className="mt-1 text-sm font-semibold text-amber-300">
                    {fullTask.result?.extractedData?.totalFound ?? 0} verified
                    item(s)
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#DFCBB8]">
                    Mode:{" "}
                    {fullTask.result?.extractedData?.resultMode ||
                      fullTask.understanding?.workflowMode ||
                      "general"}
                  </p>
                </div>

                <div className="rounded-xl border border-white/16 bg-white/[0.05] p-3.5">
                  <p className="text-[11px] text-[#DFCBB8]">
                    Cycles &amp; Logs
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#FAF5F0]">
                    {fullTask.result?.totalCycles ?? 0} browser cycle(s)
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#DFCBB8]">
                    {fullTask.logs?.length ?? 0} recorded log events
                  </p>
                </div>
              </div>

              <ExtractedResultsBlock task={fullTask} />
            </div>
          )}

          {activeTab === "steps" && <ExecutionPlanBlock task={fullTask} />}

          {activeTab === "preview" && (
            <LiveBrowserPreview
              key={`details-preview-${fullTask.id}`}
              task={fullTask}
              isControlBusy={isControlBusy}
              onPauseTask={onPauseTask}
              onResumeTask={onResumeTask}
              onStopTask={onStopTask}
            />
          )}

          {activeTab === "logs" && (
            <div className="space-y-4">
              <ActivityLogsBlock task={fullTask} />
              {fullTask.result?.cycles && fullTask.result.cycles.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#F4D6BC]">
                    Browser Execution Cycles ({fullTask.result.cycles.length})
                  </p>
                  <div className="space-y-2">
                    {fullTask.result.cycles.map((c, idx) => {
                      const action =
                        typeof c.action === "object" && c.action !== null
                          ? (c.action as { tool?: string })
                          : null;
                      const verification =
                        typeof c.verification === "object" &&
                        c.verification !== null
                          ? (c.verification as {
                              passed?: boolean;
                              reason?: string;
                            })
                          : null;
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-white/15 bg-white/[0.05] p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-amber-300">
                              Cycle {String(c.cycle ?? idx + 1)} ·{" "}
                              {action?.tool || "step"}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                verification?.passed === false
                                  ? "text-red-300"
                                  : "text-emerald-300"
                              }`}
                            >
                              {verification?.passed === false
                                ? "Failed / Retry"
                                : "Verified"}
                            </span>
                          </div>
                          {typeof c.thought === "string" && (
                            <p className="mt-1 text-[#FAF5F0]">{c.thought}</p>
                          )}
                          {verification?.reason && (
                            <p className="mt-0.5 text-[11px] text-[#DFCBB8]">
                              {verification.reason}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "results" && <ExtractedResultsBlock task={fullTask} />}

          {activeTab === "approval" && (
            <div className="space-y-4">
              {APPROVAL_TASK_STATUSES.has(fullTask.status) ? (
                <TaskApprovalBanner
                  task={fullTask}
                  isBusy={isControlBusy}
                  onResolveApproval={onResolveApproval}
                />
              ) : hasApproval && fullTask.pendingApproval ? (
                <div className="rounded-xl border border-white/18 bg-white/[0.06] p-4 text-xs">
                  <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      Approval Record ({fullTask.pendingApproval.decision})
                    </span>
                  </p>
                  <p className="mt-1.5 text-[#FAF5F0]">
                    {fullTask.pendingApproval.reason}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#DFCBB8]">
                    Action: {fullTask.pendingApproval.action.tool} · Requested{" "}
                    {formatTaskDate(fullTask.pendingApproval.requestedAt)}
                    {fullTask.pendingApproval.resolvedAt
                      ? ` · Resolved ${formatTaskDate(
                          fullTask.pendingApproval.resolvedAt
                        )}`
                      : ""}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-6 text-center text-xs text-[#DFCBB8]">
                  No approval requests have been triggered for this task.
                </div>
              )}
            </div>
          )}
        </div>
      </GlassPanel>
    </div>
  );
});
