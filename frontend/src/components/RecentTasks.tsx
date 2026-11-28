"use client";

import { Clock, Inbox, RefreshCw } from "lucide-react";
import type { Task, TaskStatus } from "@/types/task";

interface RecentTasksProps {
  tasks: Task[];
  isLoading: boolean;
  onRefresh: () => void;
}

const STATUS_STYLES: Record<TaskStatus, string> = {
  pending: "border-[#C4A484]/60 bg-[#F1EBE4] text-[#493629]",
  planning: "border-[#C4A484] bg-[#FAF8F5] text-[#967354]",
  planned: "border-sky-200 bg-sky-50 text-sky-900",
  running: "border-amber-200 bg-amber-50 text-amber-900",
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
}: RecentTasksProps) {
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

              return (
                <li
                  key={task.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[#FAF8F5]/70 sm:flex-row sm:items-center sm:justify-between"
                >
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

                  <span
                    className={`inline-flex w-fit shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${badgeStyle}`}
                  >
                    {task.status.replace("_", " ")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

