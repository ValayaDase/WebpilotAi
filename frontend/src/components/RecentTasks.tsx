"use client";

import { memo, useMemo, useState } from "react";
import {
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Square,
} from "lucide-react";
import type { Task, TaskStatus } from "@/types/task";
import {
  ACTIVE_TASK_STATUSES,
  APPROVAL_TASK_STATUSES,
  STATUS_BADGE_STYLES,
  formatTaskDate,
  getFriendlyStatusLabel,
  getTaskShortTitle,
} from "./taskUiHelpers";

type StatusFilter =
  | "all"
  | "active"
  | "approval"
  | "completed"
  | "failed"
  | "stopped";

const PAGE_SIZE = 8;

interface RecentTasksProps {
  title?: string;
  tasks: Task[];
  isLoading: boolean;
  isAuthenticated?: boolean;
  activeTaskId?: string | null;
  busyControlTaskId?: string | null;
  onRefresh: () => void;
  onOpenDetails: (taskId: string) => void;
  onExecuteTask: (taskId: string) => void;
  onPauseTask: (taskId: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onStopTask: (taskId: string) => Promise<void>;
}

const CompactTaskCard = memo(function CompactTaskCard({
  task,
  isActiveSelected,
  isControlBusy,
  onOpenDetails,
  onExecuteTask,
  onPauseTask,
  onResumeTask,
  onStopTask,
}: {
  task: Task;
  isActiveSelected: boolean;
  isControlBusy: boolean;
  onOpenDetails: (taskId: string) => void;
  onExecuteTask: (taskId: string) => void;
  onPauseTask: (taskId: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onStopTask: (taskId: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);

  const badgeClass =
    STATUS_BADGE_STYLES[task.status] ?? STATUS_BADGE_STYLES.pending;
  const hasResults = (task.result?.extractedData?.items?.length ?? 0) > 0;
  const canStart = task.status === "pending" || task.status === "planned";
  const canPause = task.status === "running" || task.status === "planning";
  const canResume = task.status === "paused";
  const isApproval = APPROVAL_TASK_STATUSES.has(task.status);
  const canStop = canPause || canResume || isApproval;

  return (
    <article
      data-task-id={task.id}
      className={`wp-card-lift rounded-3xl border p-4 sm:p-5 transition-all ${
        isActiveSelected
          ? "bg-gradient-to-br from-[#F9EFE3] to-[#F1E2CF] border-[#C69666] shadow-md shadow-[#6B3E23]/12"
          : "bg-[#FDFBF8] border-[#E7D6C2]"
      }`}
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${badgeClass}`}
            >
              {isApproval && (
                <BellRing className="h-3 w-3 wp-animate-bell" />
              )}
              {getFriendlyStatusLabel(task.status)}
            </span>

            {isActiveSelected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#5B3520] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FDFBF8]">
                Currently open
              </span>
            )}

            <span className="inline-flex items-center gap-1 text-[11.5px] text-[#8A6D57]">
              <Clock className="h-3 w-3" />
              {formatTaskDate(task.createdAt)}
            </span>

            {hasResults && (
              <span className="rounded-full bg-[#EFE2D0] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B3B25]">
                {task.result?.extractedData?.items?.length} results found
              </span>
            )}
          </div>

          <h3 className="text-[15px] font-bold text-[#2D1A10] leading-snug">
            {getTaskShortTitle(task)}
          </h3>
        </div>

        {/* Row Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canStart && (
            <button
              type="button"
              disabled={isControlBusy}
              onClick={() => onExecuteTask(task.id)}
              className="wp-btn-brown inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-4 py-2 text-[12px] font-semibold text-[#FDFBF8] shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Run Task</span>
            </button>
          )}

          {canPause && (
            <button
              type="button"
              disabled={isControlBusy}
              onClick={() => void onPauseTask(task.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFB989] bg-[#FBEBD6] px-3.5 py-2 text-[12px] font-semibold text-[#7A4414] hover:bg-[#F5DCBA] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Pause className="h-3.5 w-3.5" />
              <span>Pause</span>
            </button>
          )}

          {canResume && (
            <button
              type="button"
              disabled={isControlBusy}
              onClick={() => void onResumeTask(task.id)}
              className="wp-btn-brown inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-3.5 py-2 text-[12px] font-semibold text-[#FDFBF8] shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Resume</span>
            </button>
          )}

          {canStop && (
            <button
              type="button"
              disabled={isControlBusy}
              onClick={() => void onStopTask(task.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B0A8] bg-[#FBE5E2] px-3.5 py-2 text-[12px] font-semibold text-[#8E2B22] hover:bg-[#F6D3CD] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenDetails(task.id)}
            className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[12px] font-semibold text-[#4A2B18] cursor-pointer"
          >
            <span>{isApproval ? "Review & Approve" : "View Details"}</span>
            <ExternalLink className="h-3 w-3 text-[#7A4B2A]" />
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Hide summary" : "Show summary"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E4D2BD] bg-[#F6EDE1] text-[#6B4E3B] hover:bg-[#EAD9C4] transition-colors cursor-pointer"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 rounded-2xl bg-[#F8EFE3] border border-[#E8D7C3] p-3.5 text-[12.5px] text-[#4A2B18] space-y-1.5">
          <p>
            <span className="font-semibold">Your request:</span>{" "}
            {task.instruction}
          </p>
          {task.result?.summary && (
            <p>
              <span className="font-semibold">Summary:</span>{" "}
              {task.result.summary}
            </p>
          )}
          {task.error && (
            <p className="text-[#8E2B22]">
              <span className="font-semibold">Note:</span> {task.error}
            </p>
          )}
        </div>
      )}
    </article>
  );
});

const FILTER_OPTIONS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Working" },
  { id: "approval", label: "Needs Approval" },
  { id: "completed", label: "Done" },
  { id: "stopped", label: "Stopped" },
  { id: "failed", label: "Issues" },
];

function matchesFilter(status: TaskStatus, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "active") return ACTIVE_TASK_STATUSES.has(status);
  if (filter === "approval") return APPROVAL_TASK_STATUSES.has(status);
  return status === filter;
}

export const RecentTasks = memo(function RecentTasks({
  title = "Your Tasks",
  tasks,
  isLoading,
  isAuthenticated = true,
  activeTaskId,
  busyControlTaskId,
  onRefresh,
  onOpenDetails,
  onExecuteTask,
  onPauseTask,
  onResumeTask,
  onStopTask,
}: RecentTasksProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (!matchesFilter(task.status, filter)) return false;
      if (!q) return true;
      const goal = task.understanding?.goal?.toLowerCase() ?? "";
      return (
        task.instruction.toLowerCase().includes(q) ||
        goal.includes(q) ||
        getFriendlyStatusLabel(task.status).toLowerCase().includes(q)
      );
    });
  }, [tasks, filter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedTasks = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTasks.slice(start, start + PAGE_SIZE);
  }, [filteredTasks, safePage]);

  return (
    <section className="wp-surface wp-animate-enter rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm sm:p-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[18px] font-bold text-[#2D1A10]">{title}</h2>
          <p className="text-[13px] text-[#7A5C47]">
            {tasks.length === 0
              ? "No tasks recorded yet."
              : `Showing ${filteredTasks.length} of ${tasks.length} tasks`}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!isAuthenticated || isLoading}
          className="wp-btn-cream inline-flex items-center gap-2 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[12.5px] font-semibold text-[#4A2B18] disabled:opacity-45 disabled:cursor-not-allowed self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-[#7A4B2A] ${
              isLoading ? "animate-spin" : ""
            }`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Search & Curved Filter Pills */}
      <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A6D57]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search your tasks..."
            className="w-full rounded-full border border-[#DFCBB3] bg-[#FDFBF8] py-2.5 pl-10 pr-4 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none focus:ring-2 focus:ring-[#C88E5B]/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const isSelected = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFilter(opt.id);
                  setPage(1);
                }}
                className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? "bg-gradient-to-r from-[#7B492A] to-[#58321C] text-[#FDFBF8] shadow-sm"
                    : "bg-[#F4E9DA] text-[#5B3B25] border border-[#E3D0B8] hover:bg-[#EBD9C3]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Task List */}
      <div className="mt-5 space-y-3">
        {isLoading && tasks.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-3xl bg-[#F8EFE3] py-10 text-[13.5px] font-medium text-[#6B4E3B]">
            <Loader2 className="h-4 w-4 animate-spin text-[#7A4B2A]" />
            <span>Loading your tasks...</span>
          </div>
        ) : paginatedTasks.length === 0 ? (
          <div className="rounded-3xl bg-[#F8EFE3] border border-dashed border-[#D8BFA3] px-5 py-10 text-center">
            <p className="text-[14px] font-semibold text-[#4A2B18]">
              No matching tasks found
            </p>
            <p className="mt-1 text-[12.5px] text-[#7A5C47]">
              Try clearing the search box or switching the status filter above.
            </p>
          </div>
        ) : (
          paginatedTasks.map((task) => (
            <CompactTaskCard
              key={task.id}
              task={task}
              isActiveSelected={activeTaskId === task.id}
              isControlBusy={busyControlTaskId === task.id}
              onOpenDetails={onOpenDetails}
              onExecuteTask={onExecuteTask}
              onPauseTask={onPauseTask}
              onResumeTask={onResumeTask}
              onStopTask={onStopTask}
            />
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-5 flex items-center justify-between border-t border-[#E8DAC8] pt-4 text-[12.5px] text-[#6B4E3B]">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="wp-btn-cream inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#DFC9AF] bg-[#FBF6F0] text-[#4A2B18] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="wp-btn-cream inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#DFC9AF] bg-[#FBF6F0] text-[#4A2B18] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
});
