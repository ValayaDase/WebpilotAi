"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileCheck2,
  Inbox,
  Languages,
  Loader2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import type { CandidateOption, Task, TaskStatus } from "@/types/task";

interface ApprovalExtras {
  comment?: string;
  selectedOption?: CandidateOption | null;
  providedFields?: Record<string, string> | null;
}

interface RecentTasksProps {
  tasks: Task[];
  isLoading: boolean;
  activePreviewTaskId?: string | null;
  busyControlTaskId?: string | null;
  onSelectPreview?: (taskId: string) => void;
  onRefresh: () => void;
  onPlanTask: (taskId: string) => Promise<void>;
  onExecuteTask: (taskId: string) => Promise<void>;
  onResolveApproval: (
    taskId: string,
    approved: boolean,
    extras?: ApprovalExtras
  ) => Promise<void>;
  onPauseTask?: (taskId: string) => Promise<void>;
  onResumeTask?: (taskId: string) => Promise<void>;
  onStopTask?: (taskId: string) => Promise<void>;
}

const VERIFICATION_BADGES: Record<
  "verified" | "unavailable" | "outdated" | "unverified",
  string
> = {
  verified: "border-emerald-200 bg-emerald-50 text-emerald-900",
  unavailable: "border-red-200 bg-red-50 text-red-900",
  outdated: "border-amber-300 bg-amber-50 text-amber-950",
  unverified: "border-stone-300 bg-stone-100 text-stone-800",
};

const STATUS_STYLES: Record<TaskStatus, string> = {
  pending: "border-[#C4A484]/60 bg-[#F1EBE4] text-[#493629]",
  planning: "border-[#C4A484] bg-[#FAF8F5] text-[#967354]",
  planned: "border-sky-200 bg-sky-50 text-sky-900",
  running: "border-amber-200 bg-amber-50 text-amber-900",
  paused: "border-amber-300 bg-amber-50 text-amber-950",
  pending_form_approval: "border-orange-300 bg-orange-50 text-orange-900",
  awaiting_approval: "border-orange-300 bg-orange-50 text-orange-900",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-900",
  stopped: "border-stone-300 bg-stone-100 text-stone-800",
  failed: "border-red-200 bg-red-50 text-red-900",
};

function formatDate(isoString: string): string {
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

export function RecentTasks({
  tasks,
  isLoading,
  activePreviewTaskId = null,
  busyControlTaskId = null,
  onSelectPreview,
  onRefresh,
  onPlanTask,
  onExecuteTask,
  onResolveApproval,
  onPauseTask,
  onResumeTask,
  onStopTask,
}: RecentTasksProps) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<{
    taskId: string;
    action: string;
  } | null>(null);
  const [busyControl, setBusyControl] = useState<{
    taskId: string;
    action: "pause" | "resume" | "stop";
  } | null>(null);
  const [selectedOptionsByTask, setSelectedOptionsByTask] = useState<
    Record<string, CandidateOption>
  >({});
  const [providedFieldsByTask, setProvidedFieldsByTask] = useState<
    Record<string, Record<string, string>>
  >({});
  const [actionError, setActionError] = useState<string | null>(null);

  const runAction = async (
    taskId: string,
    action: string,
    fn: () => Promise<void>
  ) => {
    setBusyAction({ taskId, action });
    setActionError(null);
    try {
      await fn();
      setExpandedTaskId(taskId);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Action failed."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const runControlAction = async (
    taskId: string,
    action: "pause" | "resume" | "stop",
    fn?: (id: string) => Promise<void>
  ) => {
    if (!fn || busyControlTaskId === taskId || busyControl?.taskId === taskId) {
      return;
    }
    setBusyControl({ taskId, action });
    setActionError(null);
    try {
      await fn(taskId);
      setExpandedTaskId(taskId);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Control request failed."
      );
    } finally {
      setBusyControl((curr) => (curr?.taskId === taskId ? null : curr));
    }
  };

  return (
    <section aria-label="Recent tasks" className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[#81746A]">
            Recent Tasks
          </h3>
          {tasks.length > 0 && (
            <span className="rounded-full bg-[#F1EBE4] px-2.5 py-0.5 text-xs font-medium text-[#493629]">
              {tasks.length}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8DED3] bg-white px-2.5 py-1.5 text-xs font-medium text-[#81746A] transition-colors hover:border-[#C4A484] hover:text-[#493629] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900">
          {actionError}
        </div>
      )}

      <div className="rounded-2xl border border-[#E8DED3] bg-white shadow-xs">
        {isLoading && tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <RefreshCw className="h-6 w-6 animate-spin text-[#967354]" />
            <p className="mt-3 text-sm text-[#81746A]">Loading tasks...</p>
          </div>
        ) : tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F1EBE4] text-[#967354]">
              <Inbox className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-[#30251F]">
              No tasks yet. Start by giving WebPilot your first instruction.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E8DED3]">
            {tasks.map((task) => {
              const badgeStyle =
                STATUS_STYLES[task.status] ?? STATUS_STYLES.pending;
              const maxResults = task.preferences?.maxResults;
              const isExpanded = expandedTaskId === task.id;
              const isBusy = busyAction?.taskId === task.id;
              const isControlBusy =
                busyControlTaskId === task.id ||
                busyControl?.taskId === task.id;
              const extracted = task.result?.extractedData;

              return (
                <li key={task.id} className="px-5 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-[#2B211B]">
                        {task.instruction}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#81746A]">
                        <span className="font-mono text-[11px]">{task.id}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDate(task.createdAt)}
                        </span>
                        {typeof maxResults === "number" && (
                          <span>Max results: {maxResults}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex w-fit shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${badgeStyle}`}
                      >
                        {task.status.replaceAll("_", " ")}
                      </span>

                      {task.status === "pending" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(task.id, "plan", () =>
                              onPlanTask(task.id)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E8DED3] bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-[#493629] transition-colors hover:border-[#C4A484] hover:bg-[#F1EBE4] disabled:opacity-60"
                        >
                          {isBusy && busyAction?.action === "plan" ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          <span>Plan</span>
                        </button>
                      )}

                      {(task.status === "pending" ||
                        task.status === "planned") && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(task.id, "execute", () =>
                              onExecuteTask(task.id)
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#493629] px-2.5 py-1 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B] disabled:opacity-60"
                        >
                          {isBusy && busyAction?.action === "execute" ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                          <span>Run Browser</span>
                        </button>
                      )}

                      {(task.status === "running" ||
                        task.status === "planning") &&
                        onPauseTask && (
                          <button
                            type="button"
                            disabled={isControlBusy}
                            onClick={() =>
                              runControlAction(task.id, "pause", onPauseTask)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100 disabled:opacity-60"
                          >
                            {busyControl?.taskId === task.id &&
                            busyControl.action === "pause" ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Pause className="h-3 w-3" />
                            )}
                            <span>
                              {busyControl?.taskId === task.id &&
                              busyControl.action === "pause"
                                ? "Pausing..."
                                : "Pause"}
                            </span>
                          </button>
                        )}

                      {task.status === "paused" && onResumeTask && (
                        <button
                          type="button"
                          disabled={isControlBusy}
                          onClick={() =>
                            runControlAction(task.id, "resume", onResumeTask)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#493629] px-2.5 py-1 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B] disabled:opacity-60"
                        >
                          {busyControl?.taskId === task.id &&
                          busyControl.action === "resume" ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                          <span>
                            {busyControl?.taskId === task.id &&
                            busyControl.action === "resume"
                              ? "Resuming..."
                              : "Resume"}
                          </span>
                        </button>
                      )}

                      {(task.status === "running" ||
                        task.status === "planning" ||
                        task.status === "paused" ||
                        task.status === "pending_form_approval" ||
                        task.status === "awaiting_approval") &&
                        onStopTask && (
                          <button
                            type="button"
                            disabled={isControlBusy}
                            onClick={() =>
                              runControlAction(task.id, "stop", onStopTask)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
                          >
                            {busyControl?.taskId === task.id &&
                            busyControl.action === "stop" ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Square className="h-3 w-3 fill-current" />
                            )}
                            <span>
                              {busyControl?.taskId === task.id &&
                              busyControl.action === "stop"
                                ? "Stopping..."
                                : "Stop"}
                            </span>
                          </button>
                        )}

                      {onSelectPreview &&
                        (task.status === "planning" ||
                          task.status === "running" ||
                          task.status === "paused" ||
                          task.status === "pending_form_approval" ||
                          task.status === "awaiting_approval" ||
                          task.status === "completed" ||
                          task.status === "stopped" ||
                          task.status === "failed") && (
                          <button
                            type="button"
                            onClick={() => onSelectPreview(task.id)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                              activePreviewTaskId === task.id
                                ? "border-[#493629] bg-[#F1EBE4] text-[#493629]"
                                : "border-[#E8DED3] bg-white text-[#81746A] hover:border-[#C4A484] hover:text-[#493629]"
                            }`}
                          >
                            <Monitor className="h-3.5 w-3.5" />
                            <span>
                              {activePreviewTaskId === task.id
                                ? "Viewing"
                                : "Preview"}
                            </span>
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTaskId(isExpanded ? null : task.id)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E8DED3] bg-white px-2.5 py-1 text-xs font-medium text-[#81746A] transition-colors hover:text-[#493629]"
                      >
                        <span>Details</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Human Approval Banner */}
                  {(task.status === "pending_form_approval" ||
                    task.status === "awaiting_approval") &&
                    task.pendingApproval && (() => {
                      const pa = task.pendingApproval;
                      const candidates = pa.candidateOptions ?? [];
                      const missingFields = pa.missingFields ?? [];
                      const activeSelectedOption =
                        selectedOptionsByTask[task.id] ?? candidates[0] ?? null;
                      const profileDefaults = (task.preferences?.userProfile ??
                        {}) as Record<string, string | undefined>;
                      const taskProvidedFields =
                        providedFieldsByTask[task.id] ?? {};

                      const resolveApprovalClick = () => {
                        const mergedFields: Record<string, string> = {};
                        for (const mf of missingFields) {
                          const val = (
                            taskProvidedFields[mf.key] ??
                            profileDefaults[mf.key] ??
                            ""
                          ).trim();
                          if (mf.required && !val) {
                            setActionError(
                              `Please provide required detail: ${mf.label}`
                            );
                            return;
                          }
                          if (val) {
                            mergedFields[mf.key] = val;
                          }
                        }
                        if (
                          pa.approvalKind === "select_option" &&
                          candidates.length > 0 &&
                          !activeSelectedOption
                        ) {
                          setActionError("Please select an option to proceed.");
                          return;
                        }
                        void runAction(task.id, "approve", () =>
                          onResolveApproval(task.id, true, {
                            ...(activeSelectedOption
                              ? { selectedOption: activeSelectedOption }
                              : {}),
                            ...(Object.keys(mergedFields).length > 0
                              ? { providedFields: mergedFields }
                              : {}),
                          })
                        );
                      };

                      const approveButtonLabel =
                        pa.approvalKind === "select_option"
                          ? "Approve Choice & Continue"
                          : pa.approvalKind === "provide_details"
                          ? "Submit Details & Continue"
                          : "Approve & Submit";

                      return (
                        <div className="mt-3 rounded-xl border border-orange-300 bg-orange-50/80 p-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0 flex-1 space-y-2">
                              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-950">
                                <ShieldAlert className="h-4 w-4 shrink-0 text-orange-700" />
                                <span>
                                  {pa.approvalKind === "select_option"
                                    ? "Select Opportunity / Option to Proceed"
                                    : pa.approvalKind === "provide_details"
                                    ? "Missing Information Required Before Form Fill"
                                    : "Pending Form / Checkout Approval Required"}
                                </span>
                              </p>
                              <p className="text-xs text-orange-900">
                                {pa.reason}
                              </p>
                              <p className="font-mono text-[11px] text-orange-800">
                                Next Action: {pa.action.tool}
                                {" · "}Requested {formatDate(pa.requestedAt)}
                                {typeof pa.reminderCount === "number" &&
                                pa.reminderCount > 0
                                  ? ` · Reminder #${pa.reminderCount}`
                                  : ""}
                              </p>

                              {/* Candidate Selection Options */}
                              {candidates.length > 0 && (
                                <div className="mt-2 space-y-2 rounded-lg border border-orange-200 bg-white/90 p-3">
                                  <p className="text-[11px] font-semibold text-[#493629]">
                                    Select one option to open and prepare:
                                  </p>
                                  <div className="space-y-1.5">
                                    {candidates.map((opt) => {
                                      const isSelected =
                                        activeSelectedOption?.id === opt.id;
                                      return (
                                        <label
                                          key={opt.id}
                                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors ${
                                            isSelected
                                              ? "border-[#493629] bg-[#FAF8F5]"
                                              : "border-[#E8DED3] bg-white hover:bg-[#FAF8F5]/60"
                                          }`}
                                        >
                                          <input
                                            type="radio"
                                            name={`option-${task.id}`}
                                            checked={isSelected}
                                            onChange={() =>
                                              setSelectedOptionsByTask(
                                                (prev) => ({
                                                  ...prev,
                                                  [task.id]: opt,
                                                })
                                              )
                                            }
                                            className="mt-0.5 accent-[#493629]"
                                          />
                                          <div className="min-w-0 flex-1 space-y-0.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <span className="font-semibold text-[#2B211B]">
                                                {opt.title}
                                              </span>
                                              {opt.url && (
                                                <a
                                                  href={opt.url}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 text-[11px] text-[#967354] hover:underline"
                                                >
                                                  <span>Inspect</span>
                                                  <ExternalLink className="h-3 w-3" />
                                                </a>
                                              )}
                                            </div>
                                            {(opt.source || opt.locationOrPrice) && (
                                              <p className="text-[11px] text-[#81746A]">
                                                {[
                                                  opt.source,
                                                  opt.locationOrPrice,
                                                ]
                                                  .filter(Boolean)
                                                  .join(" · ")}
                                              </p>
                                            )}
                                            <p className="text-[11px] text-[#30251F]">
                                              {opt.summary}
                                            </p>
                                          </div>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Missing Essential User Form Fields */}
                              {missingFields.length > 0 && (
                                <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-orange-200 bg-white/90 p-3 sm:grid-cols-2">
                                  <p className="text-[11px] font-semibold text-[#493629] sm:col-span-2">
                                    Provide required details (never fabricated):
                                  </p>
                                  {missingFields.map((mf) => {
                                    const currentVal =
                                      taskProvidedFields[mf.key] ??
                                      profileDefaults[mf.key] ??
                                      "";
                                    const onFieldChange = (value: string) =>
                                      setProvidedFieldsByTask((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...(prev[task.id] ?? {}),
                                          [mf.key]: value,
                                        },
                                      }));

                                    return (
                                      <label
                                        key={mf.key}
                                        className={`space-y-1 text-[11px] ${
                                          mf.fieldType === "textarea"
                                            ? "sm:col-span-2"
                                            : ""
                                        }`}
                                      >
                                        <span className="font-medium text-[#493629]">
                                          {mf.label}
                                          {mf.required && (
                                            <span className="ml-0.5 text-red-600">
                                              *
                                            </span>
                                          )}
                                        </span>
                                        {mf.fieldType === "textarea" ? (
                                          <textarea
                                            rows={2}
                                            value={currentVal}
                                            onChange={(e) =>
                                              onFieldChange(e.target.value)
                                            }
                                            className="w-full rounded-lg border border-[#E8DED3] bg-white px-2.5 py-1.5 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                                          />
                                        ) : (
                                          <input
                                            type={mf.fieldType}
                                            value={currentVal}
                                            onChange={(e) =>
                                              onFieldChange(e.target.value)
                                            }
                                            className="w-full rounded-lg border border-[#E8DED3] bg-white px-2.5 py-1.5 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                                          />
                                        )}
                                      </label>
                                    );
                                  })}
                                </div>
                              )}

                              {pa.filledFieldsPreview &&
                                pa.filledFieldsPreview.length > 0 && (
                                  <div className="mt-2 rounded-lg border border-orange-200 bg-white/80 p-2.5">
                                    <p className="text-[11px] font-semibold text-[#493629]">
                                      Filled Form Values Preview:
                                    </p>
                                    <ul className="mt-1 space-y-0.5 text-[11px] text-[#30251F]">
                                      {pa.filledFieldsPreview.map(
                                        (field, idx) => (
                                          <li key={`${field.name}-${idx}`}>
                                            <span className="font-medium">
                                              {field.name}:
                                            </span>{" "}
                                            {field.value}
                                          </li>
                                        )
                                      )}
                                    </ul>
                                  </div>
                                )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy || isControlBusy}
                                onClick={resolveApprovalClick}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                              >
                                {isBusy && busyAction?.action === "approve" ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                <span>{approveButtonLabel}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy || isControlBusy}
                                onClick={() =>
                                  runAction(task.id, "reject", () =>
                                    onResolveApproval(task.id, false)
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                  {/* Expanded Task Details */}
                  {isExpanded && (
                    <div className="mt-4 space-y-4 rounded-xl border border-[#E8DED3] bg-[#FAF8F5] p-4 text-xs">
                      {task.preferences?.voiceInput && (
                        <div className="rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-[11px] text-[#30251F]">
                          <p className="inline-flex items-center gap-1.5 font-semibold text-[#493629]">
                            <Languages className="h-3.5 w-3.5 text-[#967354]" />
                            <span>
                              Voice Instruction (
                              {task.preferences.voiceInput.detectedLanguage})
                            </span>
                          </p>
                          <p className="mt-0.5 text-[#81746A]">
                            English Goal:{" "}
                            <span className="text-[#30251F]">
                              {task.preferences.voiceInput.englishInstruction}
                            </span>
                          </p>
                        </div>
                      )}

                      {task.error && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-900">
                          <strong>Error:</strong> {task.error}
                        </div>
                      )}

                      {task.result?.summary && (
                        <div>
                          <p className="font-semibold text-[#493629]">
                            Execution Summary
                          </p>
                          <p className="mt-1 leading-relaxed text-[#30251F]">
                            {task.result.summary}
                          </p>
                        </div>
                      )}

                      {/* Universal Application / Form Workflow Summary */}
                      {extracted?.applicationReport && (
                        <div className="space-y-2 rounded-xl border border-[#E8DED3] bg-white p-3.5">
                          <p className="inline-flex items-center gap-1.5 font-semibold text-[#493629]">
                            <FileCheck2 className="h-4 w-4 text-[#967354]" />
                            <span>Application &amp; Form Workflow Status</span>
                          </p>
                          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {extracted.applicationReport.selectedOpportunity && (
                              <div>
                                <dt className="text-[11px] text-[#81746A]">
                                  Selected Opportunity
                                </dt>
                                <dd className="font-medium text-[#2B211B]">
                                  {extracted.applicationReport.selectedOpportunity}
                                  {extracted.applicationReport.selectedUrl && (
                                    <a
                                      href={extracted.applicationReport.selectedUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] text-[#967354] hover:underline"
                                    >
                                      <span>Open</span>
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </dd>
                              </div>
                            )}
                            {extracted.applicationReport.approvalStatus && (
                              <div>
                                <dt className="text-[11px] text-[#81746A]">
                                  Approval Status
                                </dt>
                                <dd className="font-medium text-[#2B211B]">
                                  {extracted.applicationReport.approvalStatus}
                                </dd>
                              </div>
                            )}
                            {extracted.applicationReport.formFillingStatus && (
                              <div className="sm:col-span-2">
                                <dt className="text-[11px] text-[#81746A]">
                                  Form Filling Status
                                </dt>
                                <dd className="text-[#30251F]">
                                  {extracted.applicationReport.formFillingStatus}
                                </dd>
                              </div>
                            )}
                            {extracted.applicationReport
                              .submissionConfirmation && (
                              <div className="sm:col-span-2">
                                <dt className="text-[11px] text-[#81746A]">
                                  Submission Confirmation
                                </dt>
                                <dd className="font-medium text-emerald-900">
                                  {
                                    extracted.applicationReport
                                      .submissionConfirmation
                                  }
                                </dd>
                              </div>
                            )}
                          </dl>
                          {extracted.applicationReport.extractedRequirements &&
                            extracted.applicationReport.extractedRequirements
                              .length > 0 && (
                              <div>
                                <p className="text-[11px] font-medium text-[#81746A]">
                                  Extracted Requirements:
                                </p>
                                <ul className="mt-1 list-inside list-disc space-y-0.5 text-[11px] text-[#30251F]">
                                  {extracted.applicationReport.extractedRequirements.map(
                                    (req, idx) => (
                                      <li key={`${req}-${idx}`}>{req}</li>
                                    )
                                  )}
                                </ul>
                              </div>
                            )}
                        </div>
                      )}

                      {/* Structured Comparison Table & Metrics */}
                      {extracted &&
                        extracted.items.length > 0 &&
                        (extracted.resultMode === "comparison" ||
                          Boolean(extracted.comparisonMetrics)) && (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-[#493629]">
                                Multi-Source Ranked Comparison (
                                {extracted.totalFound})
                              </p>
                              {typeof extracted.comparisonMetrics
                                ?.duplicatesRemovedCount === "number" &&
                                extracted.comparisonMetrics
                                  .duplicatesRemovedCount > 0 && (
                                  <span className="rounded-full border border-[#E8DED3] bg-white px-2.5 py-0.5 text-[11px] text-[#81746A]">
                                    {
                                      extracted.comparisonMetrics
                                        .duplicatesRemovedCount
                                    }{" "}
                                    duplicate(s) removed
                                  </span>
                                )}
                            </div>

                            {extracted.comparisonMetrics && (
                              <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#E8DED3] bg-white p-3 sm:grid-cols-3">
                                {extracted.comparisonMetrics.bestValuePick && (
                                  <div>
                                    <p className="inline-flex items-center gap-1 text-[11px] text-[#81746A]">
                                      <Award className="h-3.5 w-3.5 text-amber-600" />
                                      <span>Top Ranked Option</span>
                                    </p>
                                    <p className="mt-0.5 font-semibold text-[#2B211B]">
                                      {extracted.comparisonMetrics.bestValuePick}
                                    </p>
                                  </div>
                                )}
                                {extracted.comparisonMetrics
                                  .lowestPriceObserved && (
                                  <div>
                                    <p className="text-[11px] text-[#81746A]">
                                      Lowest Verified Price
                                    </p>
                                    <p className="mt-0.5 font-semibold text-emerald-800">
                                      {
                                        extracted.comparisonMetrics
                                          .lowestPriceObserved
                                      }
                                    </p>
                                  </div>
                                )}
                                {extracted.comparisonMetrics
                                  .highestPriceObserved && (
                                  <div>
                                    <p className="text-[11px] text-[#81746A]">
                                      Highest Verified Price
                                    </p>
                                    <p className="mt-0.5 font-semibold text-[#2B211B]">
                                      {
                                        extracted.comparisonMetrics
                                          .highestPriceObserved
                                      }
                                    </p>
                                  </div>
                                )}
                                {extracted.comparisonMetrics
                                  .priceDifferenceSummary && (
                                  <p className="text-[11px] text-[#30251F] sm:col-span-3">
                                    <strong>Price Comparison:</strong>{" "}
                                    {
                                      extracted.comparisonMetrics
                                        .priceDifferenceSummary
                                    }
                                  </p>
                                )}
                                {extracted.comparisonMetrics
                                  .rankingMethodology && (
                                  <p className="text-[11px] text-[#81746A] sm:col-span-3">
                                    <strong>Ranking Basis:</strong>{" "}
                                    {
                                      extracted.comparisonMetrics
                                        .rankingMethodology
                                    }
                                  </p>
                                )}
                              </div>
                            )}

                            <div className="overflow-x-auto rounded-xl border border-[#E8DED3] bg-white">
                              <table className="min-w-full divide-y divide-[#E8DED3] text-left text-[11px]">
                                <thead className="bg-[#F1EBE4]/70 text-[#493629]">
                                  <tr>
                                    <th className="px-3 py-2 font-semibold">
                                      Rank
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                      Item / Variant
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                      Price / Value
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                      Specs, Rating &amp; Delivery
                                    </th>
                                    <th className="px-3 py-2 font-semibold">
                                      Source &amp; Link
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E8DED3]">
                                  {extracted.items.map((item, idx) => {
                                    const verStatus =
                                      item.verificationStatus ?? "verified";
                                    const verBadge =
                                      VERIFICATION_BADGES[verStatus] ??
                                      VERIFICATION_BADGES.verified;

                                    return (
                                      <tr
                                        key={`${item.title}-${idx}`}
                                        className="align-top hover:bg-[#FAF8F5]/60"
                                      >
                                        <td className="px-3 py-2.5 font-mono font-semibold text-[#493629]">
                                          #{item.rank ?? idx + 1}
                                        </td>
                                        <td className="px-3 py-2.5">
                                          <p className="font-semibold text-[#2B211B]">
                                            {item.title}
                                          </p>
                                          {(item.variant ||
                                            item.sellerOrOrganization ||
                                            item.subtitle) && (
                                            <p className="mt-0.5 text-[#81746A]">
                                              {[
                                                item.variant,
                                                item.sellerOrOrganization ||
                                                  item.subtitle,
                                              ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                            </p>
                                          )}
                                          {item.rankReason && (
                                            <p className="mt-1 text-[#493629]">
                                              {item.rankReason}
                                            </p>
                                          )}
                                        </td>
                                        <td className="px-3 py-2.5">
                                          <p className="font-semibold text-[#2B211B]">
                                            {item.price ||
                                              item.locationOrContext ||
                                              "Unverified"}
                                          </p>
                                          <span
                                            className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${verBadge}`}
                                          >
                                            {verStatus}
                                          </span>
                                          {item.availability && (
                                            <p className="mt-1 text-[#81746A]">
                                              {item.availability}
                                            </p>
                                          )}
                                        </td>
                                        <td className="px-3 py-2.5 text-[#30251F]">
                                          <p>
                                            {item.specifications ||
                                              item.details}
                                          </p>
                                          {(item.rating ||
                                            item.deliveryOrTimeline) && (
                                            <p className="mt-1 text-[#81746A]">
                                              {[
                                                item.rating
                                                  ? `Rating: ${item.rating}`
                                                  : null,
                                                item.deliveryOrTimeline,
                                              ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                            </p>
                                          )}
                                        </td>
                                        <td className="px-3 py-2.5">
                                          <p className="text-[#493629]">
                                            {item.sourceSite ||
                                              item.sellerOrOrganization ||
                                              "Observed Source"}
                                          </p>
                                          {item.sourceUrl ? (
                                            <a
                                              href={item.sourceUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="mt-1 inline-flex items-center gap-1 font-medium text-[#967354] hover:text-[#493629] hover:underline"
                                            >
                                              <span>Open Exact Link</span>
                                              <ExternalLink className="h-3 w-3" />
                                            </a>
                                          ) : (
                                            <span className="mt-1 block text-[#81746A]">
                                              Direct link unavailable
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                      {/* Standard Card Grid for General / Non-Comparison Results */}
                      {extracted &&
                        extracted.items.length > 0 &&
                        extracted.resultMode !== "comparison" &&
                        !extracted.comparisonMetrics && (
                          <div className="space-y-2">
                            <p className="font-semibold text-[#493629]">
                              Extracted &amp; Validated Results (
                              {extracted.totalFound})
                            </p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {extracted.items.map((item, idx) => (
                                <div
                                  key={`${item.title}-${idx}`}
                                  className="rounded-lg border border-[#E8DED3] bg-white p-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="font-medium text-[#2B211B]">
                                      {item.title}
                                    </p>
                                    {item.sourceUrl && (
                                      <a
                                        href={item.sourceUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#967354] hover:text-[#493629]"
                                        title="Open source URL"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </a>
                                    )}
                                  </div>
                                  {(item.subtitle ||
                                    item.price ||
                                    item.locationOrContext) && (
                                    <p className="mt-0.5 text-[11px] text-[#81746A]">
                                      {[
                                        item.subtitle,
                                        item.price,
                                        item.locationOrContext,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </p>
                                  )}
                                  <p className="mt-1 text-[#30251F]">
                                    {item.details}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {extracted?.unavailableOrUnverifiedNotes &&
                        extracted.unavailableOrUnverifiedNotes.length > 0 && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950">
                            <p className="inline-flex items-center gap-1.5 font-semibold">
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                              <span>Unavailable / Unverified Information</span>
                            </p>
                            <ul className="mt-1 list-inside list-disc space-y-0.5">
                              {extracted.unavailableOrUnverifiedNotes.map(
                                (note, idx) => (
                                  <li key={`${note}-${idx}`}>{note}</li>
                                )
                              )}
                            </ul>
                          </div>
                        )}

                      {extracted?.confidenceNote && (
                        <p className="text-[11px] text-[#81746A]">
                          <strong>Verification Note:</strong>{" "}
                          {extracted.confidenceNote}
                        </p>
                      )}

                      {task.plan && (
                        <div className="space-y-1.5">
                          <p className="font-semibold text-[#493629]">
                            Execution Plan ({task.plan.steps.length} steps)
                          </p>
                          <ol className="list-inside list-decimal space-y-1 text-[#30251F]">
                            {task.plan.steps.map((step) => (
                              <li key={step.stepNumber}>
                                <span className="font-mono text-[11px] text-[#967354]">
                                  [{step.actionType}]
                                </span>{" "}
                                {step.description}
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {task.logs && task.logs.length > 0 && (
                        <div className="space-y-1">
                          <p className="font-semibold text-[#493629]">
                            Activity Logs
                          </p>
                          <ul className="space-y-1 font-mono text-[11px] text-[#81746A]">
                            {task.logs.map((log, idx) => (
                              <li key={`${log.timestamp}-${idx}`}>
                                · {log.message}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
