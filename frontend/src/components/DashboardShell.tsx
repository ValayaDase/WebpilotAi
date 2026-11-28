"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, BellRing, Construction } from "lucide-react";
import {
  checkBackendHealth,
  createSchedule,
  deleteSchedule,
  executeTask,
  fetchSchedules,
  fetchTasks,
  orchestrateTask,
  runScheduleNow,
  submitTask,
  submitTaskApproval,
  toggleSchedule,
} from "@/lib/api";
import type {
  CreateSchedulePayload,
  CreateTaskPayload,
  ScheduledJob,
  Task,
} from "@/types/task";
import { FeatureCards } from "./FeatureCards";
import { Header, type SystemHealthState } from "./Header";
import { RecentTasks } from "./RecentTasks";
import { SchedulesPanel } from "./SchedulesPanel";
import { NAV_ITEMS, Sidebar, type NavItemId } from "./Sidebar";
import { TaskInputCard } from "./TaskInputCard";
import { WelcomeSection } from "./WelcomeSection";

const PLACEHOLDER_DESCRIPTIONS: Partial<Record<NavItemId, string>> = {
  "browser-activity":
    "Live browser session streaming and visual screenshots will appear here. You can already view step-by-step browser cycle logs inside Recent Tasks -> Details.",
  reports:
    "Exportable comparison reports across runs will be available here. Extracted task results are already visible inside each completed task.",
  settings:
    "Agent model configuration, default headless preferences, and credential vaults will be configurable here.",
};

export function DashboardShell() {
  const [activeNav, setActiveNav] = useState<NavItemId>("dashboard");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [healthState, setHealthState] = useState<SystemHealthState>("checking");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [schedules, setSchedules] = useState<ScheduledJob[]>([]);
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(true);

  const loadTasks = useCallback(async () => {
    setIsLoadingTasks(true);
    try {
      const response = await fetchTasks();
      setTasks(response.tasks);
    } catch {
      // Keep existing tasks if backend is temporarily unreachable
    } finally {
      setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function initializeDashboard() {
      const [healthResult, tasksResult, schedulesResult] =
        await Promise.allSettled([
          checkBackendHealth(),
          fetchTasks(),
          fetchSchedules(),
        ]);

      if (isCancelled) {
        return;
      }

      if (
        healthResult.status === "fulfilled" &&
        healthResult.value.success &&
        healthResult.value.status === "healthy"
      ) {
        setHealthState("ready");
      } else {
        setHealthState("offline");
      }

      if (tasksResult.status === "fulfilled") {
        setTasks(tasksResult.value.tasks);
      }
      if (schedulesResult.status === "fulfilled") {
        setSchedules(schedulesResult.value.jobs);
      }

      setIsLoadingTasks(false);
      setIsLoadingSchedules(false);
    }

    void initializeDashboard();

    return () => {
      isCancelled = true;
    };
  }, []);

  // Poll every 30s while tasks are running or awaiting human form approval so reminders appear automatically
  useEffect(() => {
    const hasActiveOrPending = tasks.some(
      (t) =>
        t.status === "running" ||
        t.status === "planning" ||
        t.status === "pending_form_approval" ||
        t.status === "awaiting_approval"
    );

    if (!hasActiveOrPending) {
      return undefined;
    }

    const timer = setInterval(() => {
      void fetchTasks()
        .then((res) => setTasks(res.tasks))
        .catch(() => {});
    }, 30_000);

    return () => clearInterval(timer);
  }, [tasks]);

  const replaceTask = (updated: Task) => {
    setTasks((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleTaskSubmit = async (payload: CreateTaskPayload) => {
    const response = await submitTask(payload);
    setTasks((prev) => [response.task, ...prev]);
    setHealthState("ready");
  };

  const handlePlanTask = async (taskId: string) => {
    const response = await orchestrateTask(taskId);
    replaceTask(response.task);
  };

  const handleExecuteTask = async (taskId: string) => {
    const response = await executeTask(taskId, false);
    replaceTask(response.task);
  };

  const handleResolveApproval = async (taskId: string, approved: boolean) => {
    const response = await submitTaskApproval(taskId, {
      approved,
      headless: false,
    });
    replaceTask(response.task);
  };

  const handleCreateSchedule = async (payload: CreateSchedulePayload) => {
    const response = await createSchedule(payload);
    setSchedules((prev) => [response.job, ...prev]);
  };

  const handleRunScheduleNow = async (jobId: string) => {
    const response = await runScheduleNow(jobId, false);
    setSchedules((prev) =>
      prev.map((j) => (j.id === response.job.id ? response.job : j))
    );
    setTasks((prev) => [response.task, ...prev]);
  };

  const handleToggleSchedule = async (jobId: string, enabled: boolean) => {
    const response = await toggleSchedule(jobId, enabled);
    setSchedules((prev) =>
      prev.map((j) => (j.id === response.job.id ? response.job : j))
    );
  };

  const handleDeleteSchedule = async (jobId: string) => {
    await deleteSchedule(jobId);
    setSchedules((prev) => prev.filter((j) => j.id !== jobId));
  };

  const activeNavItem =
    NAV_ITEMS.find((item) => item.id === activeNav) ?? NAV_ITEMS[0];
  const placeholderCopy = PLACEHOLDER_DESCRIPTIONS[activeNav];
  const pendingApprovalTasks = tasks.filter(
    (t) =>
      t.status === "pending_form_approval" || t.status === "awaiting_approval"
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#30251F]">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      <div
        className={`flex min-h-screen flex-col transition-all duration-200 ${
          isSidebarCollapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        <Header
          title={activeNavItem.label}
          healthState={healthState}
          pendingApprovalCount={pendingApprovalTasks.length}
          onReviewApprovals={() => setActiveNav("task-history")}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenSettings={() => setActiveNav("settings")}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-8 sm:px-6 lg:px-8">
          {pendingApprovalTasks.length > 0 && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-2xl border border-orange-300 bg-orange-50 px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-orange-700" />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-orange-950">
                    Reminder: {pendingApprovalTasks.length} task
                    {pendingApprovalTasks.length > 1 ? "s are" : " is"} saved as{" "}
                    <span className="font-mono text-xs">
                      pending form approval
                    </span>
                  </p>
                  <p className="text-xs text-orange-900">
                    WebPilot filled out the form/cart and stopped before
                    submitting. Please review and approve or reject to continue.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveNav("task-history")}
                className="shrink-0 rounded-xl bg-orange-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-orange-900"
              >
                Review &amp; Approve
              </button>
            </div>
          )}
          {placeholderCopy ? (
            <section className="rounded-2xl border border-[#E8DED3] bg-white p-8 shadow-xs">
              <div className="flex max-w-xl flex-col items-start gap-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EBE4] text-[#493629]">
                  <Construction className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold text-[#2B211B]">
                    {activeNavItem.label}
                  </h2>
                  <p className="text-sm leading-relaxed text-[#81746A]">
                    {placeholderCopy}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("dashboard")}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#493629] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Return to Dashboard</span>
                </button>
              </div>
            </section>
          ) : activeNav === "schedules" ? (
            <SchedulesPanel
              jobs={schedules}
              isLoading={isLoadingSchedules}
              onCreateJob={handleCreateSchedule}
              onRunNow={handleRunScheduleNow}
              onToggleJob={handleToggleSchedule}
              onDeleteJob={handleDeleteSchedule}
            />
          ) : activeNav === "task-history" ? (
            <>
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold tracking-tight text-[#2B211B]">
                    Task History
                  </h2>
                  <p className="text-sm text-[#81746A]">
                    Review submitted tasks, plans, extracted data, and pending
                    approvals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("new-task")}
                  className="rounded-xl bg-[#493629] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B]"
                >
                  New Task
                </button>
              </div>
              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                onRefresh={loadTasks}
                onPlanTask={handlePlanTask}
                onExecuteTask={handleExecuteTask}
                onResolveApproval={handleResolveApproval}
              />
            </>
          ) : (
            <>
              <WelcomeSection />
              <TaskInputCard onSubmitTask={handleTaskSubmit} />
              <FeatureCards />
              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                onRefresh={loadTasks}
                onPlanTask={handlePlanTask}
                onExecuteTask={handleExecuteTask}
                onResolveApproval={handleResolveApproval}
              />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
