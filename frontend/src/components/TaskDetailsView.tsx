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
  getFriendlyStatusLabel,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1A10]/60 p-2 sm:p-4 lg:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wp-surface wp-animate-enter flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[2rem] border border-[#D7BD9E] bg-[#FDFBF8] p-0 text-[#2D1A10] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7D5C0] bg-gradient-to-r from-[#F8EFE3] to-[#F3E5D4] px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-semibold ${badgeStyle}`}
              >
                {getFriendlyStatusLabel(fullTask.status)}
              </span>
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#7A5C47]">
                <Clock className="h-3 w-3" />
                {formatTaskDate(fullTask.createdAt)}
              </span>
            </div>
            <p className="text-[15px] font-bold leading-snug text-[#2D1A10] sm:text-[17px]">
              {fullTask.instruction}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canPause && (
              <button
                type="button"
                disabled={isControlBusy}
                onClick={() => void onPauseTask(fullTask.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#DFB989] bg-[#FBEBD6] px-3.5 py-1.5 text-xs font-semibold text-[#7A4414] hover:bg-[#F5DCBA] transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
            )}
            {canResume && (
              <button
                type="button"
                disabled={isControlBusy}
                onClick={() => void onResumeTask(fullTask.id)}
                className="wp-btn-brown inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-3.5 py-1.5 text-xs font-semibold text-[#FDFBF8] shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Resume</span>
              </button>
            )}
            {canStop && (
              <button
                type="button"
                disabled={isControlBusy}
                onClick={() => void onStopTask(fullTask.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B0A8] bg-[#FBE5E2] px-3.5 py-1.5 text-xs font-semibold text-[#8E2B22] hover:bg-[#F6D3CD] transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={refreshFullTask}
              disabled={isLoadingFull}
              className="wp-btn-cream inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DFC9AF] bg-[#FBF6F0] text-[#4A2B18] cursor-pointer"
              aria-label="Refresh task details"
              title="Refresh details"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingFull ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close task details"
              className="wp-btn-cream inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#DFC9AF] bg-[#FBF6F0] text-[#4A2B18] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#E7D5C0] bg-[#FAF4EC] px-4 py-2.5 sm:px-6">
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-[#7B492A] to-[#58321C] text-[#FDFBF8] shadow-sm"
                    : "text-[#6B4E3B] hover:bg-[#EFE2D1] hover:text-[#2D1A10]"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-[#FFE6C7]" : "text-[#8E5731]"
                  }`}
                />
                <span>{tab.label}</span>
                {countBadge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                      active
                        ? "bg-[#FDFBF8]/20 text-[#FDFBF8]"
                        : "bg-[#E7D5C0] text-[#4A2B18]"
                    }`}
                  >
                    {countBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Panel Body */}
        <div className="flex-1 overflow-y-auto bg-[#FDFBF8] p-4 sm:p-6">
          {isLoadingFull && (fullTask.logs?.length ?? 0) === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs font-medium text-[#7A5C47]">
              <Loader2 className="h-4 w-4 animate-spin text-[#8E5731]" />
              <span>Loading details...</span>
            </div>
          ) : null}

          {activeTab === "overview" && (
            <div className="space-y-4">
              {fullTask.error && (
                <div className="rounded-2xl border border-[#E8B3AC] bg-[#FBE5E2] p-4 text-xs text-[#9A2F26]">
                  <strong>Note:</strong> {fullTask.error}
                </div>
              )}

              <TaskApprovalBanner
                task={fullTask}
                isBusy={isControlBusy}
                onResolveApproval={onResolveApproval}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
                  <p className="text-[11.5px] font-medium text-[#7A5C47]">
                    Progress
                  </p>
                  <p className="mt-1 text-[14px] font-bold text-[#2D1A10]">
                    {stats.totalSteps > 0
                      ? `${stats.completedSteps} / ${stats.totalSteps} steps`
                      : getFriendlyStatusLabel(fullTask.status)}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#7A5C47]">
                    {stats.stepLabel}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
                  <p className="text-[11.5px] font-medium text-[#7A5C47]">
                    Results Found
                  </p>
                  <p className="mt-1 text-[14px] font-bold text-[#6B3E23]">
                    {fullTask.result?.extractedData?.totalFound ?? 0} verified
                    item(s)
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#7A5C47]">
                    Type:{" "}
                    {fullTask.result?.extractedData?.resultMode ||
                      fullTask.understanding?.workflowMode ||
                      "general"}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-4">
                  <p className="text-[11.5px] font-medium text-[#7A5C47]">
                    Browser Actions
                  </p>
                  <p className="mt-1 text-[14px] font-bold text-[#2D1A10]">
                    {fullTask.result?.totalCycles ?? 0} step(s) taken
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#7A5C47]">
                    {fullTask.logs?.length ?? 0} saved notes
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
                <div className="space-y-2.5">
                  <p className="text-[13px] font-bold text-[#4A2B18]">
                    Step-by-step Browser Actions ({fullTask.result.cycles.length})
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
                          className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#6B3E23]">
                              Step {String(c.cycle ?? idx + 1)} ·{" "}
                              {action?.tool || "action"}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                verification?.passed === false
                                  ? "bg-[#FBE5E2] text-[#9A2F26]"
                                  : "bg-[#E6EFE4] text-[#285A34]"
                              }`}
                            >
                              {verification?.passed === false
                                ? "Retried"
                                : "Done"}
                            </span>
                          </div>
                          {typeof c.thought === "string" && (
                            <p className="mt-1.5 text-[#2D1A10]">{c.thought}</p>
                          )}
                          {verification?.reason && (
                            <p className="mt-0.5 text-[11.5px] text-[#7A5C47]">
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
                <div className="rounded-3xl border border-[#BAD2B5] bg-[#EAF2E8] p-4 text-xs text-[#285A34]">
                  <p className="inline-flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      Approval Recorded ({fullTask.pendingApproval.decision})
                    </span>
                  </p>
                  <p className="mt-1.5 text-[#2D1A10]">
                    {fullTask.pendingApproval.reason}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#5B3B25]">
                    Action: {fullTask.pendingApproval.action.tool} · Requested{" "}
                    {formatTaskDate(fullTask.pendingApproval.requestedAt)}
                    {fullTask.pendingApproval.resolvedAt
                      ? ` · Updated ${formatTaskDate(
                          fullTask.pendingApproval.resolvedAt
                        )}`
                      : ""}
                  </p>
                </div>
              ) : (
                <div className="rounded-3xl border border-dashed border-[#D8BFA3] bg-[#FAF3EA] px-4 py-8 text-center text-xs text-[#7A5C47]">
                  No approvals were needed for this task.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
