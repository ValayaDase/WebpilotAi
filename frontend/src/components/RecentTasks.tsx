"use client";

import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Inbox,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { Task, TaskStatus } from "@/types/task";

interface RecentTasksProps {
  tasks: Task[];
  isLoading: boolean;
  onRefresh: () => void;
  onPlanTask: (taskId: string) => Promise<void>;
  onExecuteTask: (taskId: string) => Promise<void>;
  onResolveApproval: (taskId: string, approved: boolean) => Promise<void>;
}

const STATUS_STYLES: Record<TaskStatus, string> = {
  pending: "border-[#C4A484]/60 bg-[#F1EBE4] text-[#493629]",
  planning: "border-[#C4A484] bg-[#FAF8F5] text-[#967354]",
  planned: "border-sky-200 bg-sky-50 text-sky-900",
  running: "border-amber-200 bg-amber-50 text-amber-900",
  pending_form_approval: "border-orange-300 bg-orange-50 text-orange-900",
  awaiting_approval: "border-orange-300 bg-orange-50 text-orange-900",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-900",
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
  onRefresh,
  onPlanTask,
  onExecuteTask,
  onResolveApproval,
}: RecentTasksProps) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<{
    taskId: string;
    action: string;
  } | null>(null);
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
                    task.pendingApproval && (
                      <div className="mt-3 rounded-xl border border-orange-300 bg-orange-50/80 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1.5">
                            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-950">
                              <ShieldAlert className="h-4 w-4 text-orange-700" />
                              <span>
                                Pending Form / Checkout Approval Required
                              </span>
                            </p>
                            <p className="text-xs text-orange-900">
                              {task.pendingApproval.reason}
                            </p>
                            <p className="font-mono text-[11px] text-orange-800">
                              Next Action: {task.pendingApproval.action.tool}
                              {" · "}Requested{" "}
                              {formatDate(task.pendingApproval.requestedAt)}
                              {typeof task.pendingApproval.reminderCount ===
                                "number" &&
                              task.pendingApproval.reminderCount > 0
                                ? ` · Reminder #${task.pendingApproval.reminderCount}`
                                : ""}
                            </p>

                            {task.pendingApproval.filledFieldsPreview &&
                              task.pendingApproval.filledFieldsPreview.length >
                                0 && (
                                <div className="mt-2 rounded-lg border border-orange-200 bg-white/80 p-2.5">
                                  <p className="text-[11px] font-semibold text-[#493629]">
                                    Filled Form Values Preview:
                                  </p>
                                  <ul className="mt-1 space-y-0.5 text-[11px] text-[#30251F]">
                                    {task.pendingApproval.filledFieldsPreview.map(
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
                              disabled={isBusy}
                              onClick={() =>
                                runAction(task.id, "approve", () =>
                                  onResolveApproval(task.id, true)
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                            >
                              {isBusy && busyAction?.action === "approve" ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>Approve &amp; Submit</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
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
                    )}

                  {/* Expanded Task Details */}
                  {isExpanded && (
                    <div className="mt-4 space-y-4 rounded-xl border border-[#E8DED3] bg-[#FAF8F5] p-4 text-xs">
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

                      {extracted && extracted.items.length > 0 && (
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
                                {(item.subtitle || item.locationOrContext) && (
                                  <p className="mt-0.5 text-[11px] text-[#81746A]">
                                    {[item.subtitle, item.locationOrContext]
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
