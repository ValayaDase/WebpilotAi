"use client";

import { memo, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Square,
} from "lucide-react";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import type { Task, TaskStatus } from "@/types/task";
import {
  ACTIVE_TASK_STATUSES,
  APPROVAL_TASK_STATUSES,
  STATUS_BADGE_STYLES,
  formatTaskDate,
  getTaskShortTitle,
} from "./taskUiHelpers";

type StatusFilterOption =
  | "all"
  | "active"
  | "approval"
  | "completed"
  | "paused"
  | "stopped_failed";

const FILTER_OPTIONS: Array<{ id: StatusFilterOption; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "approval", label: "Needs Approval" },
  { id: "completed", label: "Completed" },
  { id: "paused", label: "Paused" },
  { id: "stopped_failed", label: "Stopped / Failed" },
];

const PAGE_SIZE = 8;

interface CompactTaskCardProps {
  task: Task;
  isActiveTask: boolean;
  isControlBusy: boolean;
  onOpenDetails: (taskId: string) => void;
  onExecuteTask: (taskId: string) => Promise<void>;
  onPauseTask: (taskId: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onStopTask: (taskId: string) => Promise<void>;
}

const CompactTaskCard = memo(function CompactTaskCard({
  task,
  isActiveTask,
  isControlBusy,
  onOpenDetails,
  onExecuteTask,
  onPauseTask,
  onResumeTask,
  onStopTask,
}: CompactTaskCardProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const badgeStyle =
    STATUS_BADGE_STYLES[task.status] ?? STATUS_BADGE_STYLES.pending;
  const itemsCount = task.result?.extractedData?.items?.length ?? 0;
  const totalFound = task.result?.extractedData?.totalFound ?? itemsCount;
  const logsCount = task.logsCount ?? task.logs?.length ?? 0;
  const descriptionPreview =
    task.result?.summary ||
    task.pendingApproval?.reason ||
    task.error ||
    task.instruction;

  const trigger = async (action: string, fn: () => Promise<void>) => {
    if (busyAction || isControlBusy) return;
    setBusyAction(action);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <li
      data-task-id={task.id}
      className={`group rounded-xl border p-4 transition-colors ${
        isActiveTask
          ? "border-amber-400/50 bg-amber-500/[0.12]"
          : "border-white/15 bg-white/[0.05] hover:border-white/25 hover:bg-white/[0.08]"
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${badgeStyle}`}
            >
              {task.status.replaceAll("_", " ")}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#DFCBB8]">
              <Clock className="h-3 w-3" />
              {formatTaskDate(task.createdAt)}
            </span>
            {totalFound > 0 && (
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-100">
                {totalFound} result{totalFound === 1 ? "" : "s"}
              </span>
            )}
            {logsCount > 0 && (
              <span className="text-[11px] text-[#C8B29F]">
                {logsCount} log{logsCount === 1 ? "" : "s"}
              </span>
            )}
          </div>

          <h4 className="line-clamp-1 text-sm font-semibold text-[#FAF5F0]">
            {getTaskShortTitle(task)}
          </h4>
          <p className="line-clamp-2 text-xs leading-relaxed text-[#DFCBB8]">
            {descriptionPreview}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {(task.status === "pending" || task.status === "planned") && (
            <GlassButton
              type="button"
              size="sm"
              variant="prominent"
              lens={false}
              disabled={busyAction !== null || isControlBusy}
              onClick={() => void trigger("run", () => onExecuteTask(task.id))}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white"
            >
              {busyAction === "run" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Play className="h-3 w-3" />
              )}
              <span>Run</span>
            </GlassButton>
          )}

          {(task.status === "running" || task.status === "planning") && (
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              disabled={busyAction !== null || isControlBusy}
              onClick={() => void trigger("pause", () => onPauseTask(task.id))}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1.5 text-xs font-medium !text-amber-100"
            >
              <Pause className="h-3 w-3" />
              <span>Pause</span>
            </GlassButton>
          )}

          {task.status === "paused" && (
            <GlassButton
              type="button"
              size="sm"
              variant="prominent"
              lens={false}
              disabled={busyAction !== null || isControlBusy}
              onClick={() => void trigger("resume", () => onResumeTask(task.id))}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white"
            >
              <Play className="h-3 w-3" />
              <span>Resume</span>
            </GlassButton>
          )}

          {(task.status === "running" ||
            task.status === "planning" ||
            task.status === "paused" ||
            APPROVAL_TASK_STATUSES.has(task.status)) && (
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              disabled={busyAction !== null || isControlBusy}
              onClick={() => void trigger("stop", () => onStopTask(task.id))}
              className="inline-flex items-center gap-1 rounded-lg border border-red-400/45 bg-red-500/20 px-2.5 py-1.5 text-xs font-medium !text-red-100"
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
            onClick={() => onOpenDetails(task.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/22 bg-white/[0.1] px-3 py-1.5 text-xs font-semibold !text-[#FAF5F0] hover:border-amber-400/45 hover:bg-white/[0.16]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-amber-300" />
            <span>
              {APPROVAL_TASK_STATUSES.has(task.status)
                ? "Review & Approve"
                : "View Details"}
            </span>
          </GlassButton>
        </div>
      </div>
    </li>
  );
});

interface RecentTasksProps {
  title?: string;
  tasks: Task[];
  isLoading: boolean;
  activeTaskId?: string | null;
  busyControlTaskId?: string | null;
  onRefresh: () => void;
  onOpenDetails: (taskId: string) => void;
  onExecuteTask: (taskId: string) => Promise<void>;
  onPauseTask: (taskId: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onStopTask: (taskId: string) => Promise<void>;
}

function matchesFilter(status: TaskStatus, filter: StatusFilterOption): boolean {
  if (filter === "all") return true;
  if (filter === "active") return ACTIVE_TASK_STATUSES.has(status);
  if (filter === "approval") return APPROVAL_TASK_STATUSES.has(status);
  if (filter === "completed") return status === "completed";
  if (filter === "paused") return status === "paused";
  return status === "stopped" || status === "failed";
}

export const RecentTasks = memo(function RecentTasks({
  title = "Recent Tasks",
  tasks,
  isLoading,
  activeTaskId = null,
  busyControlTaskId = null,
  onRefresh,
  onOpenDetails,
  onExecuteTask,
  onPauseTask,
  onResumeTask,
  onStopTask,
}: RecentTasksProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>("all");
  const [currentPage, setCurrentPage] = useState(1);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (!matchesFilter(t.status, statusFilter)) return false;
      if (!q) return true;
      return (
        t.instruction.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.understanding?.goal || "").toLowerCase().includes(q) ||
        (t.result?.summary || "").toLowerCase().includes(q)
      );
    });
  }, [tasks, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedTasks = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTasks.slice(start, start + PAGE_SIZE);
  }, [filteredTasks, safePage]);

  return (
    <section aria-label="Recent tasks" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[#FAF8F5] drop-shadow-xs">
            {title}
          </h3>
          {tasks.length > 0 && (
            <span className="rounded-full border border-white/24 bg-white/[0.14] px-2.5 py-0.5 text-xs font-semibold text-[#FAF5F0]">
              {filteredTasks.length}
              {filteredTasks.length !== tasks.length ? ` / ${tasks.length}` : ""}
            </span>
          )}
        </div>

        <GlassButton
          type="button"
          size="sm"
          variant="soft"
          lens={false}
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/24 bg-white/[0.12] px-3 py-1.5 text-xs font-semibold !text-[#FAF5F0]"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
          />
          <span>Refresh</span>
        </GlassButton>
      </div>

      {/* Search & Status Filters */}
      <GlassPanel
        variant="panel"
        preset="standard"
        lens={false}
        className="space-y-4 rounded-2xl border border-white/22 bg-[#160A07]/48 p-4 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-md sm:p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#DFCBB8]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search tasks by keyword, URL, or ID..."
              aria-label="Search tasks"
              className="w-full rounded-xl border border-white/20 bg-black/35 py-2 pl-9 pr-3 text-xs text-[#FAF5F0] placeholder:text-[#DEC8B4]/60 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(opt.id);
                    setCurrentPage(1);
                  }}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-amber-400/55 bg-amber-500/25 text-amber-100"
                      : "border-white/18 bg-white/[0.06] text-[#DFCBB8] hover:bg-white/[0.12] hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {isLoading && tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <RefreshCw className="h-6 w-6 animate-spin text-amber-300" />
            <p className="mt-3 text-sm font-medium text-[#DFCBB8]">
              Loading tasks...
            </p>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/[0.1] text-amber-200">
              <Inbox className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-[#FAF5F0]">
              {tasks.length === 0
                ? "No tasks yet"
                : "No tasks match your search or status filter"}
            </p>
            <p className="mt-1 text-xs text-[#DFCBB8]">
              {tasks.length === 0
                ? "Enter an instruction above and click Submit & Run to begin."
                : "Try clearing the filter or search query."}
            </p>
          </div>
        ) : (
          <>
            <ul className="space-y-2.5">
              {paginatedTasks.map((task) => (
                <CompactTaskCard
                  key={task.id}
                  task={task}
                  isActiveTask={task.id === activeTaskId}
                  isControlBusy={busyControlTaskId === task.id}
                  onOpenDetails={onOpenDetails}
                  onExecuteTask={onExecuteTask}
                  onPauseTask={onPauseTask}
                  onResumeTask={onResumeTask}
                  onStopTask={onStopTask}
                />
              ))}
            </ul>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-xs text-[#DFCBB8]">
                <span>
                  Page <strong className="text-[#FAF5F0]">{safePage}</strong> of{" "}
                  <strong className="text-[#FAF5F0]">{totalPages}</strong> (
                  {filteredTasks.length} total)
                </span>
                <div className="flex items-center gap-2">
                  <GlassButton
                    type="button"
                    size="sm"
                    variant="soft"
                    lens={false}
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/[0.08] px-2.5 py-1 text-xs !text-[#FAF5F0] disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Prev</span>
                  </GlassButton>
                  <GlassButton
                    type="button"
                    size="sm"
                    variant="soft"
                    lens={false}
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/[0.08] px-2.5 py-1 text-xs !text-[#FAF5F0] disabled:opacity-45"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </GlassButton>
                </div>
              </div>
            )}
          </>
        )}
      </GlassPanel>
    </section>
  );
});
