"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BellRing, Construction, Globe } from "lucide-react";
import {
  checkBackendHealth,
  createSchedule,
  deleteSchedule,
  executeTask,
  fetchSchedules,
  fetchTasks,
  orchestrateTask,
  pauseTask,
  resumeTask,
  runScheduleNow,
  stopTask,
  submitTask,
  submitTaskApproval,
  toggleSchedule,
} from "@/lib/api";
import type {
  AppNotification,
  CandidateOption,
  CreateSchedulePayload,
  CreateTaskPayload,
  NotificationType,
  ScheduledJob,
  Task,
  TaskStatus,
} from "@/types/task";
import { FeatureCards } from "./FeatureCards";
import { Header, type SystemHealthState } from "./Header";
import { LiveBrowserPreview } from "./LiveBrowserPreview";
import { NotificationToastStack } from "./NotificationCenter";
import { RecentTasks } from "./RecentTasks";
import { SchedulesPanel } from "./SchedulesPanel";
import { NAV_ITEMS, Sidebar, type NavItemId } from "./Sidebar";
import { TaskInputCard } from "./TaskInputCard";
import { WelcomeSection } from "./WelcomeSection";

const PLACEHOLDER_DESCRIPTIONS: Partial<Record<NavItemId, string>> = {
  reports:
    "Exportable comparison reports across runs will be available here. Extracted task results are already visible inside each completed task.",
  settings:
    "Agent model configuration, default headless preferences, and credential vaults will be configurable here.",
};

function buildTaskNotification(
  task: Task,
  type: NotificationType,
  dedupeKey: string
): AppNotification {
  const detailsByType: Record<
    NotificationType,
    { title: string; message: string }
  > = {
    running: {
      title: "Task started running",
      message: "Autonomous browser agent is executing your task.",
    },
    completed: {
      title: "Task completed successfully",
      message: task.result?.summary || "Browser execution finished.",
    },
    failed: {
      title: "Task execution failed",
      message: task.error || "Execution ended with an error.",
    },
    approval_required: {
      title: "Human approval required",
      message:
        task.pendingApproval?.reason ||
        "Agent paused at a sensitive step waiting for approval.",
    },
    paused: {
      title: "Task paused",
      message: "Execution paused safely with browser session preserved.",
    },
    resumed: {
      title: "Task resumed",
      message: "Continuing execution from the paused step.",
    },
    stopped: {
      title: "Task stopped",
      message: "Task execution was stopped and browser resources cleaned up.",
    },
  };

  const info = detailsByType[type];
  return {
    id: dedupeKey,
    dedupeKey,
    type,
    title: info.title,
    message: info.message,
    taskId: task.id,
    instruction: task.instruction,
    timestamp: new Date().toISOString(),
    read: false,
  };
}

const MAX_VISIBLE_TOASTS = 3;

export function DashboardShell() {
  const [activeNav, setActiveNav] = useState<NavItemId>("dashboard");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [healthState, setHealthState] = useState<SystemHealthState>("checking");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [schedules, setSchedules] = useState<ScheduledJob[]>([]);
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(true);
  const [previewTaskId, setPreviewTaskId] = useState<string | null>(null);
  const [executingTaskId, setExecutingTaskId] = useState<string | null>(null);
  const [busyControlTaskId, setBusyControlTaskId] = useState<string | null>(
    null
  );
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<AppNotification[]>([]);

  const tasksRef = useRef<Task[]>([]);
  const prevStatusMapRef = useRef<Map<string, TaskStatus>>(new Map());
  const episodeMapRef = useRef<
    Map<string, { runSeq: number; pauseSeq: number }>
  >(new Map());
  const emittedKeysRef = useRef<Set<string>>(new Set());
  const optimisticGuardRef = useRef<
    Map<
      string,
      {
        expectedStatus: TaskStatus;
        staleStatuses: Set<TaskStatus>;
        expiresAt: number;
      }
    >
  >(new Map());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const busyControlSetRef = useRef<Set<string>>(new Set());
  const resumingSetRef = useRef<Set<string>>(new Set());
  const lastMutationAtRef = useRef<number>(0);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushNotifications = useCallback(
    (alerts: AppNotification[], options: { showToasts?: boolean } = {}) => {
      if (alerts.length === 0) return;
      const { showToasts = true } = options;

      setNotifications((prev) => {
        const existingKeys = new Set(prev.map((n) => n.dedupeKey));
        const uniqueIncoming = alerts.filter(
          (a) => !existingKeys.has(a.dedupeKey)
        );
        if (uniqueIncoming.length === 0) return prev;
        return [...uniqueIncoming, ...prev].slice(0, 50);
      });

      if (!showToasts) return;

      const updatedTaskIds = new Set(alerts.map((a) => a.taskId));
      setToasts((prev) => {
        const existingKeys = new Set(prev.map((t) => t.dedupeKey));
        const dedupedIncoming = alerts.filter(
          (a) => !existingKeys.has(a.dedupeKey)
        );
        if (dedupedIncoming.length === 0) return prev;

        // Keep at most one active toast per task so rapid transitions update in place
        const remaining = prev.filter((t) => !updatedTaskIds.has(t.taskId));
        for (const removed of prev) {
          if (updatedTaskIds.has(removed.taskId)) {
            const oldTimer = toastTimersRef.current.get(removed.id);
            if (oldTimer) {
              clearTimeout(oldTimer);
              toastTimersRef.current.delete(removed.id);
            }
          }
        }
        return [...dedupedIncoming, ...remaining].slice(0, MAX_VISIBLE_TOASTS);
      });

      for (const alert of alerts) {
        const existingTimer = toastTimersRef.current.get(alert.id);
        if (existingTimer) {
          clearTimeout(existingTimer);
        }
        const timeoutMs =
          alert.type === "approval_required" || alert.type === "failed"
            ? 8500
            : 5000;
        const timer = setTimeout(() => {
          dismissToast(alert.id);
        }, timeoutMs);
        toastTimersRef.current.set(alert.id, timer);
      }
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const processTaskList = useCallback(
    (nextTasks: Task[], options: { isInitial?: boolean } = {}) => {
      const { isInitial = false } = options;
      const now = Date.now();
      const newAlerts: AppNotification[] = [];

      const currentById = new Map(tasksRef.current.map((t) => [t.id, t]));
      const mergedTasks = nextTasks.map((incoming) => {
        const guard = optimisticGuardRef.current.get(incoming.id);
        if (guard) {
          if (now > guard.expiresAt || !guard.staleStatuses.has(incoming.status)) {
            optimisticGuardRef.current.delete(incoming.id);
          } else {
            const current = currentById.get(incoming.id);
            if (current) {
              return current;
            }
          }
        }
        return incoming;
      });

      for (const task of mergedTasks) {
        const prevStatus = prevStatusMapRef.current.get(task.id);
        prevStatusMapRef.current.set(task.id, task.status);

        const ep = episodeMapRef.current.get(task.id) ?? {
          runSeq: 0,
          pauseSeq: 0,
        };

        let type: NotificationType | null = null;
        if (isInitial) {
          if (
            task.status === "pending_form_approval" ||
            task.status === "awaiting_approval"
          ) {
            type = "approval_required";
          }
        } else if (prevStatus !== task.status) {
          if (
            (prevStatus === "completed" ||
              prevStatus === "failed" ||
              prevStatus === "stopped") &&
            task.status === "running"
          ) {
            ep.runSeq += 1;
            ep.pauseSeq = 0;
          }

          if (task.status === "completed") {
            type = "completed";
          } else if (task.status === "failed") {
            type = "failed";
          } else if (task.status === "stopped") {
            type = "stopped";
          } else if (
            task.status === "pending_form_approval" ||
            task.status === "awaiting_approval"
          ) {
            type = "approval_required";
          } else if (task.status === "paused") {
            type = "paused";
          } else if (prevStatus === "paused" && task.status === "running") {
            type = "resumed";
          } else if (
            task.status === "running" &&
            (prevStatus === undefined ||
              prevStatus === "pending" ||
              prevStatus === "planning" ||
              prevStatus === "planned")
          ) {
            type = "running";
          }
        }

        if (!type) {
          episodeMapRef.current.set(task.id, ep);
          continue;
        }

        let dedupeKey: string;
        if (type === "approval_required") {
          const reqStamp =
            task.pendingApproval?.requestedAt || `r${ep.runSeq}_pending`;
          dedupeKey = `${task.id}:approval:${reqStamp}`;
        } else if (type === "paused") {
          dedupeKey = `${task.id}:r${ep.runSeq}:p${ep.pauseSeq}:paused`;
        } else if (type === "resumed") {
          dedupeKey = `${task.id}:r${ep.runSeq}:p${ep.pauseSeq}:resumed`;
          ep.pauseSeq += 1;
        } else {
          dedupeKey = `${task.id}:r${ep.runSeq}:${type}`;
        }

        episodeMapRef.current.set(task.id, ep);

        if (emittedKeysRef.current.has(dedupeKey)) {
          continue;
        }
        emittedKeysRef.current.add(dedupeKey);
        newAlerts.push(buildTaskNotification(task, type, dedupeKey));
      }

      tasksRef.current = mergedTasks;
      setTasks(mergedTasks);

      if (newAlerts.length > 0) {
        pushNotifications(
          isInitial ? newAlerts.slice(0, 1) : newAlerts,
          { showToasts: !isInitial }
        );
      }
    },
    [pushNotifications]
  );

  const upsertTaskAndNotify = useCallback(
    (updated: Task) => {
      const curr = tasksRef.current;
      const exists = curr.some((item) => item.id === updated.id);
      const next = exists
        ? curr.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...curr];
      processTaskList(next);
    },
    [processTaskList]
  );

  const loadTasks = useCallback(async () => {
    setIsLoadingTasks(true);
    try {
      const response = await fetchTasks();
      processTaskList(response.tasks);
    } catch {
      // Keep existing tasks if backend is temporarily unreachable
    } finally {
      setIsLoadingTasks(false);
    }
  }, [processTaskList]);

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
        const loadedTasks = tasksResult.value.tasks;
        processTaskList(loadedTasks, { isInitial: true });
        const liveTask = loadedTasks.find(
          (t) =>
            t.status === "running" ||
            t.status === "paused" ||
            t.status === "pending_form_approval" ||
            t.status === "awaiting_approval"
        );
        if (liveTask) {
          setPreviewTaskId((curr) => curr ?? liveTask.id);
        }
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
  }, [processTaskList]);

  // Poll smoothly without resetting timer on every state update
  const isAnyRunning =
    Boolean(executingTaskId) ||
    tasks.some((t) => t.status === "running" || t.status === "planning");
  const hasPausedOrApproval = tasks.some(
    (t) =>
      t.status === "paused" ||
      t.status === "pending_form_approval" ||
      t.status === "awaiting_approval"
  );
  const pollIntervalMs = isAnyRunning ? 3_000 : hasPausedOrApproval ? 15_000 : 0;

  useEffect(() => {
    if (pollIntervalMs <= 0) {
      return undefined;
    }

    const timer = setInterval(() => {
      const pollStartedAt = Date.now();
      void fetchTasks()
        .then((res) => {
          if (pollStartedAt >= lastMutationAtRef.current) {
            processTaskList(res.tasks);
          }
        })
        .catch(() => {});
    }, pollIntervalMs);

    return () => clearInterval(timer);
  }, [pollIntervalMs, processTaskList]);

  const handleTaskSubmit = async (payload: CreateTaskPayload) => {
    lastMutationAtRef.current = Date.now();
    const response = await submitTask(payload);
    lastMutationAtRef.current = Date.now();
    upsertTaskAndNotify(response.task);
    setHealthState("ready");
  };

  const handlePlanTask = async (taskId: string) => {
    lastMutationAtRef.current = Date.now();
    const response = await orchestrateTask(taskId);
    lastMutationAtRef.current = Date.now();
    upsertTaskAndNotify(response.task);
  };

  const handleExecuteTask = async (taskId: string) => {
    lastMutationAtRef.current = Date.now();
    setPreviewTaskId(taskId);
    setExecutingTaskId(taskId);
    optimisticGuardRef.current.set(taskId, {
      expectedStatus: "running",
      staleStatuses: new Set(["pending", "planned", "planning"]),
      expiresAt: Date.now() + 8000,
    });
    const existing = tasksRef.current.find((item) => item.id === taskId);
    if (existing) {
      upsertTaskAndNotify({ ...existing, status: "running", error: null });
    }
    try {
      const response = await executeTask(taskId, false);
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      upsertTaskAndNotify(response.task);
    } catch (error) {
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      await loadTasks();
      throw error;
    } finally {
      setExecutingTaskId((curr) => (curr === taskId ? null : curr));
    }
  };

  const handleResolveApproval = async (
    taskId: string,
    approved: boolean,
    options?: {
      comment?: string;
      selectedOption?: CandidateOption | null;
      providedFields?: Record<string, string> | null;
    }
  ) => {
    lastMutationAtRef.current = Date.now();
    setPreviewTaskId(taskId);
    if (approved) {
      setExecutingTaskId(taskId);
      optimisticGuardRef.current.set(taskId, {
        expectedStatus: "running",
        staleStatuses: new Set(["pending_form_approval", "awaiting_approval"]),
        expiresAt: Date.now() + 8000,
      });
      const existing = tasksRef.current.find((item) => item.id === taskId);
      if (existing) {
        upsertTaskAndNotify({ ...existing, status: "running", error: null });
      }
    }
    try {
      const response = await submitTaskApproval(taskId, {
        approved,
        headless: false,
        ...(options?.comment ? { comment: options.comment } : {}),
        ...(options?.selectedOption
          ? { selectedOption: options.selectedOption }
          : {}),
        ...(options?.providedFields
          ? { providedFields: options.providedFields }
          : {}),
      });
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      upsertTaskAndNotify(response.task);
    } catch (error) {
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      await loadTasks();
      throw error;
    } finally {
      setExecutingTaskId((curr) => (curr === taskId ? null : curr));
    }
  };

  const handlePauseTask = async (taskId: string) => {
    if (busyControlSetRef.current.has(taskId)) return;
    busyControlSetRef.current.add(taskId);
    setBusyControlTaskId(taskId);
    lastMutationAtRef.current = Date.now();
    optimisticGuardRef.current.set(taskId, {
      expectedStatus: "paused",
      staleStatuses: new Set(["running", "planning"]),
      expiresAt: Date.now() + 6000,
    });
    try {
      const response = await pauseTask(taskId);
      lastMutationAtRef.current = Date.now();
      if (!response.pending) {
        optimisticGuardRef.current.delete(taskId);
      }
      upsertTaskAndNotify(response.task);
      if (response.pending) {
        setTimeout(() => {
          void fetchTasks()
            .then((res) => processTaskList(res.tasks))
            .catch(() => {});
        }, 900);
      }
    } catch (error) {
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      await loadTasks();
      throw error;
    } finally {
      busyControlSetRef.current.delete(taskId);
      setBusyControlTaskId((curr) => (curr === taskId ? null : curr));
    }
  };

  const handleResumeTask = async (taskId: string) => {
    if (
      busyControlSetRef.current.has(taskId) ||
      resumingSetRef.current.has(taskId)
    ) {
      return;
    }
    resumingSetRef.current.add(taskId);
    lastMutationAtRef.current = Date.now();
    setPreviewTaskId(taskId);
    setExecutingTaskId(taskId);
    optimisticGuardRef.current.set(taskId, {
      expectedStatus: "running",
      staleStatuses: new Set(["paused"]),
      expiresAt: Date.now() + 8000,
    });

    const existing = tasksRef.current.find((item) => item.id === taskId);
    if (existing && existing.status === "paused") {
      upsertTaskAndNotify({ ...existing, status: "running", error: null });
    }

    try {
      const response = await resumeTask(taskId, false);
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      upsertTaskAndNotify(response.task);
    } catch (error) {
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      await loadTasks();
      throw error;
    } finally {
      resumingSetRef.current.delete(taskId);
      setExecutingTaskId((curr) => (curr === taskId ? null : curr));
    }
  };

  const handleStopTask = async (taskId: string) => {
    if (busyControlSetRef.current.has(taskId)) return;
    busyControlSetRef.current.add(taskId);
    setBusyControlTaskId(taskId);
    lastMutationAtRef.current = Date.now();
    optimisticGuardRef.current.set(taskId, {
      expectedStatus: "stopped",
      staleStatuses: new Set([
        "running",
        "planning",
        "paused",
        "pending_form_approval",
        "awaiting_approval",
      ]),
      expiresAt: Date.now() + 6000,
    });
    try {
      const response = await stopTask(taskId);
      lastMutationAtRef.current = Date.now();
      if (!response.pending) {
        optimisticGuardRef.current.delete(taskId);
      }
      upsertTaskAndNotify(response.task);
      if (response.pending) {
        setTimeout(() => {
          void fetchTasks()
            .then((res) => processTaskList(res.tasks))
            .catch(() => {});
        }, 700);
      }
    } catch (error) {
      lastMutationAtRef.current = Date.now();
      optimisticGuardRef.current.delete(taskId);
      await loadTasks();
      throw error;
    } finally {
      busyControlSetRef.current.delete(taskId);
      setBusyControlTaskId((curr) => (curr === taskId ? null : curr));
    }
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleClearNotifications = () => {
    setNotifications([]);
  };

  const handleSelectNotification = (notification: AppNotification) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notification.id ? { ...n, read: true } : n))
    );
    dismissToast(notification.id);
    setPreviewTaskId(notification.taskId);
    if (
      activeNav !== "dashboard" &&
      activeNav !== "task-history" &&
      activeNav !== "browser-activity"
    ) {
      setActiveNav("dashboard");
    }
  };

  const handleCreateSchedule = async (payload: CreateSchedulePayload) => {
    const response = await createSchedule(payload);
    setSchedules((prev) => [response.job, ...prev]);
  };

  const handleRunScheduleNow = async (jobId: string) => {
    lastMutationAtRef.current = Date.now();
    const response = await runScheduleNow(jobId, false);
    setSchedules((prev) =>
      prev.map((j) => (j.id === response.job.id ? response.job : j))
    );
    lastMutationAtRef.current = Date.now();
    upsertTaskAndNotify(response.task);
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
  const previewTask =
    (previewTaskId ? tasks.find((t) => t.id === previewTaskId) : null) ??
    (activeNav === "browser-activity" ? tasks[0] ?? null : null);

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
          notifications={notifications}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClearNotifications={handleClearNotifications}
          onSelectNotification={handleSelectNotification}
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
          ) : activeNav === "browser-activity" ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold tracking-tight text-[#2B211B]">
                    Browser Activity
                  </h2>
                  <p className="text-sm text-[#81746A]">
                    Real-time Playwright Chromium stream and live agent action
                    logs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("dashboard")}
                  className="rounded-xl border border-[#E8DED3] bg-white px-4 py-2 text-sm font-medium text-[#493629] transition-colors hover:bg-[#F1EBE4]"
                >
                  Back to Dashboard
                </button>
              </div>

              {previewTask ? (
                <LiveBrowserPreview
                  key={previewTask.id}
                  task={previewTask}
                  isStartingExecution={executingTaskId === previewTask.id}
                  isControlBusy={busyControlTaskId === previewTask.id}
                  onPauseTask={handlePauseTask}
                  onResumeTask={handleResumeTask}
                  onStopTask={handleStopTask}
                />
              ) : (
                <section className="rounded-2xl border border-[#E8DED3] bg-white p-8 text-center shadow-xs">
                  <div className="mx-auto flex max-w-md flex-col items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EBE4] text-[#493629]">
                      <Globe className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-medium text-[#2B211B]">
                      No browser session selected yet.
                    </p>
                    <p className="text-xs text-[#81746A]">
                      Submit a task and click <strong>Run Browser</strong> to
                      watch the Chromium session stream live here.
                    </p>
                  </div>
                </section>
              )}

              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                activePreviewTaskId={previewTask?.id ?? null}
                busyControlTaskId={busyControlTaskId}
                onSelectPreview={(id) => setPreviewTaskId(id)}
                onRefresh={loadTasks}
                onPlanTask={handlePlanTask}
                onExecuteTask={handleExecuteTask}
                onResolveApproval={handleResolveApproval}
                onPauseTask={handlePauseTask}
                onResumeTask={handleResumeTask}
                onStopTask={handleStopTask}
              />
            </div>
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
              {previewTask && (
                <LiveBrowserPreview
                  key={previewTask.id}
                  task={previewTask}
                  isStartingExecution={executingTaskId === previewTask.id}
                  isControlBusy={busyControlTaskId === previewTask.id}
                  onPauseTask={handlePauseTask}
                  onResumeTask={handleResumeTask}
                  onStopTask={handleStopTask}
                  onClose={() => setPreviewTaskId(null)}
                />
              )}
              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                activePreviewTaskId={previewTask?.id ?? null}
                busyControlTaskId={busyControlTaskId}
                onSelectPreview={(id) => setPreviewTaskId(id)}
                onRefresh={loadTasks}
                onPlanTask={handlePlanTask}
                onExecuteTask={handleExecuteTask}
                onResolveApproval={handleResolveApproval}
                onPauseTask={handlePauseTask}
                onResumeTask={handleResumeTask}
                onStopTask={handleStopTask}
              />
            </>
          ) : (
            <>
              <WelcomeSection />
              <TaskInputCard onSubmitTask={handleTaskSubmit} />
              {previewTask && (
                <LiveBrowserPreview
                  key={previewTask.id}
                  task={previewTask}
                  isStartingExecution={executingTaskId === previewTask.id}
                  isControlBusy={busyControlTaskId === previewTask.id}
                  onPauseTask={handlePauseTask}
                  onResumeTask={handleResumeTask}
                  onStopTask={handleStopTask}
                  onClose={() => setPreviewTaskId(null)}
                />
              )}
              <FeatureCards />
              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                activePreviewTaskId={previewTask?.id ?? null}
                busyControlTaskId={busyControlTaskId}
                onSelectPreview={(id) => setPreviewTaskId(id)}
                onRefresh={loadTasks}
                onPlanTask={handlePlanTask}
                onExecuteTask={handleExecuteTask}
                onResolveApproval={handleResolveApproval}
                onPauseTask={handlePauseTask}
                onResumeTask={handleResumeTask}
                onStopTask={handleStopTask}
              />
            </>
          )}
        </main>
      </div>

      <NotificationToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        onSelect={handleSelectNotification}
      />
    </div>
  );
}
