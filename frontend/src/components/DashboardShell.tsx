"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Globe, PlusCircle } from "lucide-react";
import {
  checkBackendHealth,
  createSchedule,
  deleteSchedule,
  executeTask,
  fetchSchedules,
  fetchTaskById,
  fetchTasks,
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
import { ActiveTaskSection } from "./ActiveTaskSection";
import { GlassButton } from "./glassyui/glass-button";
import { GlassPanel } from "./glassyui/glass-panel";
import Grainient from "./Grainient";
import { Header, type SystemHealthState } from "./Header";
import { LiveBrowserPreview } from "./LiveBrowserPreview";
import { NotificationToastStack } from "./NotificationCenter";
import { RecentTasks } from "./RecentTasks";
import { SchedulesPanel } from "./SchedulesPanel";
import { SettingsPanel } from "./SettingsPanel";
import { NAV_ITEMS, Sidebar, type NavItemId } from "./Sidebar";
import { TaskDetailsView, type TaskDetailsTabId } from "./TaskDetailsView";
import { TaskInputCard } from "./TaskInputCard";
import {
  ACTIVE_TASK_STATUSES,
  APPROVAL_TASK_STATUSES,
} from "./taskUiHelpers";
import { WelcomeSection } from "./WelcomeSection";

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

function isTaskEffectivelyEqual(prev: Task, next: Task): boolean {
  if (prev === next) return true;
  if (
    prev.status !== next.status ||
    prev.updatedAt !== next.updatedAt ||
    prev.error !== next.error ||
    (prev.logsCount ?? prev.logs?.length ?? 0) !==
      (next.logsCount ?? next.logs?.length ?? 0) ||
    prev.progress?.updatedAt !== next.progress?.updatedAt ||
    prev.progress?.completedSteps !== next.progress?.completedSteps ||
    prev.progress?.currentUrl !== next.progress?.currentUrl ||
    prev.progress?.partialItemsCount !== next.progress?.partialItemsCount ||
    prev.result?.summary !== next.result?.summary ||
    (prev.result?.extractedData?.totalFound ?? 0) !==
      (next.result?.extractedData?.totalFound ?? 0) ||
    prev.pendingApproval?.decision !== next.pendingApproval?.decision ||
    prev.pendingApproval?.requestedAt !== next.pendingApproval?.requestedAt
  ) {
    return false;
  }
  return true;
}

function subscribeLocalPref(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("webpilot-pref-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("webpilot-pref-change", callback);
  };
}

function readLocalBoolPref(key: string, fallback: boolean): boolean {
  try {
    const val = window.localStorage.getItem(key);
    if (val === null) return fallback;
    return val === "1";
  } catch {
    return fallback;
  }
}

function writeLocalBoolPref(key: string, next: boolean) {
  try {
    window.localStorage.setItem(key, next ? "1" : "0");
    window.dispatchEvent(new Event("webpilot-pref-change"));
  } catch {
    // Ignore storage access failures
  }
}

const MAX_VISIBLE_TOASTS = 3;

export function DashboardShell() {
  const [activeNav, setActiveNav] = useState<NavItemId>("overview");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [healthState, setHealthState] = useState<SystemHealthState>("checking");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);
  const [schedules, setSchedules] = useState<ScheduledJob[]>([]);
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(true);

  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [dismissedBannerId, setDismissedBannerId] = useState<string | null>(
    null
  );
  const [showActiveLivePreview, setShowActiveLivePreview] = useState(true);
  const [executingTaskId, setExecutingTaskId] = useState<string | null>(null);
  const [busyControlTaskId, setBusyControlTaskId] = useState<string | null>(
    null
  );
  const [detailsModal, setDetailsModal] = useState<{
    taskId: string;
    initialTab: TaskDetailsTabId;
  } | null>(null);

  const autoOpenPreview = useSyncExternalStore(
    subscribeLocalPref,
    () => readLocalBoolPref("webpilot.autoOpenPreview", true),
    () => true
  );
  const defaultHeadless = useSyncExternalStore(
    subscribeLocalPref,
    () => readLocalBoolPref("webpilot.defaultHeadless", false),
    () => false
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
  const submitInFlightRef = useRef<boolean>(false);
  const lastMutationAtRef = useRef<number>(0);

  const handleToggleAutoOpenPreview = useCallback((next: boolean) => {
    writeLocalBoolPref("webpilot.autoOpenPreview", next);
  }, []);

  const handleToggleDefaultHeadless = useCallback((next: boolean) => {
    writeLocalBoolPref("webpilot.defaultHeadless", next);
  }, []);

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
      let listChanged = nextTasks.length !== tasksRef.current.length;

      const mergedTasks = nextTasks.map((incoming, idx) => {
        const guard = optimisticGuardRef.current.get(incoming.id);
        let chosen = incoming;
        if (guard) {
          if (now > guard.expiresAt || !guard.staleStatuses.has(incoming.status)) {
            optimisticGuardRef.current.delete(incoming.id);
          } else {
            const current = currentById.get(incoming.id);
            if (current) {
              chosen = current;
            }
          }
        }

        const prevItem = currentById.get(chosen.id);
        if (prevItem && isTaskEffectivelyEqual(prevItem, chosen)) {
          if (tasksRef.current[idx]?.id !== prevItem.id) {
            listChanged = true;
          }
          return prevItem;
        }
        listChanged = true;
        return chosen;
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
          if (APPROVAL_TASK_STATUSES.has(task.status)) {
            type = "approval_required";
          }
        } else if (prevStatus !== task.status) {
          if (
            (prevStatus === "completed" ||
              prevStatus === "failed" ||
              prevStatus === "stopped") &&
            (task.status === "running" || task.status === "planning")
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
          } else if (APPROVAL_TASK_STATUSES.has(task.status)) {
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

      if (listChanged) {
        tasksRef.current = mergedTasks;
        setTasks(mergedTasks);
      }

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

  const loadTasksSummary = useCallback(async () => {
    setIsLoadingTasks(true);
    try {
      const response = await fetchTasks({ view: "summary", limit: 60 });
      processTaskList(response.tasks);
    } catch {
      // Keep existing tasks if temporarily unreachable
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
          fetchTasks({ view: "summary", limit: 60 }),
          fetchSchedules(),
        ]);

      if (isCancelled) return;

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
            t.status === "planning" ||
            t.status === "paused" ||
            APPROVAL_TASK_STATUSES.has(t.status)
        );
        if (liveTask) {
          setActiveTaskId((curr) => curr ?? liveTask.id);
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

  const activeTask = useMemo(() => {
    if (activeTaskId) {
      const matched = tasks.find((t) => t.id === activeTaskId);
      if (matched && dismissedBannerId !== matched.id) {
        return matched;
      }
    }
    const fallbackLive = tasks.find(
      (t) =>
        (t.status === "running" ||
          t.status === "planning" ||
          t.status === "paused" ||
          APPROVAL_TASK_STATUSES.has(t.status)) &&
        dismissedBannerId !== t.id
    );
    return fallbackLive ?? null;
  }, [tasks, activeTaskId, dismissedBannerId]);

  const isActiveTaskRunning = Boolean(
    activeTask &&
      (activeTask.status === "running" || activeTask.status === "planning")
  );
  const anyBackgroundRunning = useMemo(
    () =>
      Boolean(executingTaskId) ||
      tasks.some((t) => t.status === "running" || t.status === "planning"),
    [executingTaskId, tasks]
  );

  // Tier 1 Fast Poll: Poll ONLY the single active task at 1.35s for real-time progress & items
  useEffect(() => {
    if (!activeTask || !isActiveTaskRunning) {
      return undefined;
    }
    const targetId = activeTask.id;
    const timer = setInterval(() => {
      const pollStartedAt = Date.now();
      void fetchTaskById(targetId)
        .then((res) => {
          if (pollStartedAt >= lastMutationAtRef.current) {
            upsertTaskAndNotify(res.task);
          }
          if (
            res.task.status !== "running" &&
            res.task.status !== "planning"
          ) {
            setExecutingTaskId((curr) => (curr === targetId ? null : curr));
          }
        })
        .catch(() => {});
    }, 1350);

    return () => clearInterval(timer);
  }, [activeTask, isActiveTaskRunning, upsertTaskAndNotify]);

  // Tier 2 Lightweight List Sync: Poll summary list infrequently when background tasks run
  useEffect(() => {
    if (!anyBackgroundRunning) {
      return undefined;
    }
    const timer = setInterval(() => {
      const pollStartedAt = Date.now();
      void fetchTasks({ view: "summary", limit: 60 })
        .then((res) => {
          if (pollStartedAt >= lastMutationAtRef.current) {
            processTaskList(res.tasks);
          }
        })
        .catch(() => {});
    }, 7000);

    return () => clearInterval(timer);
  }, [anyBackgroundRunning, processTaskList]);

  // Unified Submit & Run handler — creates task AND starts execution immediately
  const handleTaskSubmitAndRun = useCallback(
    async (payload: CreateTaskPayload) => {
      if (submitInFlightRef.current) {
        return;
      }
      submitInFlightRef.current = true;
      lastMutationAtRef.current = Date.now();

      try {
        const createdResp = await submitTask(payload);
        const createdTask = createdResp.task;
        setHealthState("ready");

        lastMutationAtRef.current = Date.now();
        setDismissedBannerId(null);
        setActiveTaskId(createdTask.id);
        setShowActiveLivePreview(autoOpenPreview);
        setExecutingTaskId(createdTask.id);

        optimisticGuardRef.current.set(createdTask.id, {
          expectedStatus: "planning",
          staleStatuses: new Set(["pending"]),
          expiresAt: Date.now() + 8000,
        });
        upsertTaskAndNotify({
          ...createdTask,
          status: "planning",
          progress: {
            phase: "planning",
            currentStepIndex: 0,
            totalSteps: 0,
            completedSteps: 0,
            currentStepLabel: "Starting agent & preparing execution plan...",
            currentUrl: null,
            cycle: 0,
            maxCycles: 20,
            completedSources: 0,
            failedSources: 0,
            partialItemsCount: 0,
          },
        });

        setActiveNav((curr) => (curr === "new-task" ? "overview" : curr));

        try {
          const execResp = await executeTask(
            createdTask.id,
            defaultHeadless,
            true
          );
          lastMutationAtRef.current = Date.now();
          if (execResp.task.status !== "planning" && execResp.task.status !== "running") {
            optimisticGuardRef.current.delete(createdTask.id);
            setExecutingTaskId((curr) =>
              curr === createdTask.id ? null : curr
            );
          }
          upsertTaskAndNotify(execResp.task);
        } catch (execErr) {
          optimisticGuardRef.current.delete(createdTask.id);
          setExecutingTaskId((curr) =>
            curr === createdTask.id ? null : curr
          );
          await loadTasksSummary();
          throw execErr;
        }
      } finally {
        submitInFlightRef.current = false;
      }
    },
    [
      autoOpenPreview,
      defaultHeadless,
      loadTasksSummary,
      upsertTaskAndNotify,
    ]
  );

  const handleExecuteTask = useCallback(
    async (taskId: string) => {
      lastMutationAtRef.current = Date.now();
      setDismissedBannerId(null);
      setActiveTaskId(taskId);
      setShowActiveLivePreview(autoOpenPreview);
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
        const response = await executeTask(taskId, defaultHeadless, true);
        lastMutationAtRef.current = Date.now();
        if (response.task.status !== "planning" && response.task.status !== "running") {
          optimisticGuardRef.current.delete(taskId);
          setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        }
        upsertTaskAndNotify(response.task);
      } catch (error) {
        lastMutationAtRef.current = Date.now();
        optimisticGuardRef.current.delete(taskId);
        setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        await loadTasksSummary();
        throw error;
      }
    },
    [autoOpenPreview, defaultHeadless, loadTasksSummary, upsertTaskAndNotify]
  );

  const handleResolveApproval = useCallback(
    async (
      taskId: string,
      approved: boolean,
      options?: {
        comment?: string;
        selectedOption?: CandidateOption | null;
        providedFields?: Record<string, string> | null;
      }
    ) => {
      lastMutationAtRef.current = Date.now();
      setDismissedBannerId(null);
      setActiveTaskId(taskId);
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
          headless: defaultHeadless,
          async: approved,
          ...(options?.comment ? { comment: options.comment } : {}),
          ...(options?.selectedOption
            ? { selectedOption: options.selectedOption }
            : {}),
          ...(options?.providedFields
            ? { providedFields: options.providedFields }
            : {}),
        });
        lastMutationAtRef.current = Date.now();
        if (response.task.status !== "running") {
          optimisticGuardRef.current.delete(taskId);
          setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        }
        upsertTaskAndNotify(response.task);
      } catch (error) {
        lastMutationAtRef.current = Date.now();
        optimisticGuardRef.current.delete(taskId);
        setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        await loadTasksSummary();
        throw error;
      }
    },
    [defaultHeadless, loadTasksSummary, upsertTaskAndNotify]
  );

  const handlePauseTask = useCallback(
    async (taskId: string) => {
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
          setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        }
        upsertTaskAndNotify(response.task);
        if (response.pending) {
          setTimeout(() => {
            void fetchTaskById(taskId)
              .then((res) => upsertTaskAndNotify(res.task))
              .catch(() => {});
          }, 900);
        }
      } catch (error) {
        lastMutationAtRef.current = Date.now();
        optimisticGuardRef.current.delete(taskId);
        await loadTasksSummary();
        throw error;
      } finally {
        busyControlSetRef.current.delete(taskId);
        setBusyControlTaskId((curr) => (curr === taskId ? null : curr));
      }
    },
    [loadTasksSummary, upsertTaskAndNotify]
  );

  const handleResumeTask = useCallback(
    async (taskId: string) => {
      if (
        busyControlSetRef.current.has(taskId) ||
        resumingSetRef.current.has(taskId)
      ) {
        return;
      }
      resumingSetRef.current.add(taskId);
      lastMutationAtRef.current = Date.now();
      setActiveTaskId(taskId);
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
        const response = await resumeTask(taskId, defaultHeadless, true);
        lastMutationAtRef.current = Date.now();
        if (response.task.status !== "running") {
          optimisticGuardRef.current.delete(taskId);
          setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        }
        upsertTaskAndNotify(response.task);
      } catch (error) {
        lastMutationAtRef.current = Date.now();
        optimisticGuardRef.current.delete(taskId);
        setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        await loadTasksSummary();
        throw error;
      } finally {
        resumingSetRef.current.delete(taskId);
      }
    },
    [defaultHeadless, loadTasksSummary, upsertTaskAndNotify]
  );

  const handleStopTask = useCallback(
    async (taskId: string) => {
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
          setExecutingTaskId((curr) => (curr === taskId ? null : curr));
        }
        upsertTaskAndNotify(response.task);
        if (response.pending) {
          setTimeout(() => {
            void fetchTaskById(taskId)
              .then((res) => upsertTaskAndNotify(res.task))
              .catch(() => {});
          }, 700);
        }
      } catch (error) {
        lastMutationAtRef.current = Date.now();
        optimisticGuardRef.current.delete(taskId);
        await loadTasksSummary();
        throw error;
      } finally {
        busyControlSetRef.current.delete(taskId);
        setBusyControlTaskId((curr) => (curr === taskId ? null : curr));
      }
    },
    [loadTasksSummary, upsertTaskAndNotify]
  );

  const handleCreateSchedule = useCallback(
    async (payload: CreateSchedulePayload) => {
      const response = await createSchedule(payload);
      setSchedules((prev) => [response.job, ...prev]);
    },
    []
  );

  const handleToggleSchedule = useCallback(
    async (jobId: string, enabled: boolean) => {
      const response = await toggleSchedule(jobId, enabled);
      setSchedules((prev) =>
        prev.map((item) => (item.id === jobId ? response.job : item))
      );
    },
    []
  );

  const handleDeleteSchedule = useCallback(async (jobId: string) => {
    await deleteSchedule(jobId);
    setSchedules((prev) => prev.filter((item) => item.id !== jobId));
  }, []);

  const handleRunScheduleNow = useCallback(
    async (jobId: string) => {
      const response = await runScheduleNow(jobId, false);
      setSchedules((prev) =>
        prev.map((item) => (item.id === jobId ? response.job : item))
      );
      if (response.task) {
        setActiveTaskId(response.task.id);
        setDismissedBannerId(null);
        upsertTaskAndNotify(response.task);
      }
      setTimeout(() => {
        void fetchSchedules()
          .then((res) => setSchedules(res.jobs))
          .catch(() => {});
        void loadTasksSummary();
      }, 2500);
    },
    [loadTasksSummary, upsertTaskAndNotify]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifications((prev) =>
      prev.map((item) => (item.read ? item : { ...item, read: true }))
    );
  }, []);

  const handleClearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const handleOpenDetails = useCallback(
    (taskId: string, initialTab: TaskDetailsTabId = "overview") => {
      setDetailsModal({ taskId, initialTab });
    },
    []
  );

  const handleCloseDetails = useCallback(() => {
    setDetailsModal(null);
  }, []);

  const handleSelectNotification = useCallback(
    (notification: AppNotification) => {
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notification.id ? { ...item, read: true } : item
        )
      );
      dismissToast(notification.id);
      handleOpenDetails(
        notification.taskId,
        notification.type === "approval_required" ? "approval" : "overview"
      );
    },
    [dismissToast, handleOpenDetails]
  );

  const activeNavItem =
    NAV_ITEMS.find((item) => item.id === activeNav) ?? NAV_ITEMS[0];
  const pendingApprovalTasks = useMemo(
    () => tasks.filter((item) => APPROVAL_TASK_STATUSES.has(item.status)),
    [tasks]
  );
  const activeTasksCount = useMemo(
    () => tasks.filter((item) => ACTIVE_TASK_STATUSES.has(item.status)).length,
    [tasks]
  );
  const modalTask = useMemo(
    () =>
      detailsModal
        ? tasks.find((t) => t.id === detailsModal.taskId) ?? null
        : null,
    [detailsModal, tasks]
  );
  const activityPreviewTask = useMemo(
    () =>
      activeTask ??
      tasks.find((t) =>
        [
          "running",
          "planning",
          "paused",
          "pending_form_approval",
          "awaiting_approval",
          "completed",
          "stopped",
          "failed",
        ].includes(t.status)
      ) ??
      null,
    [activeTask, tasks]
  );

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#120704] text-[#FAF5F0]">
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{ contain: "strict" }}
      >
        <Grainient
          colors={["#000000", "#2a0f0a", "#9a3412", "#f97316", "#c1891b"]}
          angle={55}
          flow={0.8}
          silk={0.35}
          grainAmount={0.08}
          type="linear"
          bands={1}
          softness={1}
          scale={1}
          speed={1}
          grainSize={1.2}
          grainAnimated
          contrast={1}
          saturation={1}
          variation={0}
          interactive
          stir={1}
          clickSwirl
          intro
          lightMode={false}
          dpr={1.25}
          style={{ contain: "strict" }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/35" />
      </div>

      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        activeCount={activeTasksCount}
        pendingApprovalCount={pendingApprovalTasks.length}
      />

      <div
        className={`relative z-10 flex min-h-screen flex-col transition-all duration-200 ${
          isSidebarCollapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        <Header
          title={activeNavItem.label}
          healthState={healthState}
          pendingApprovalCount={pendingApprovalTasks.length}
          onReviewApprovals={() => {
            if (pendingApprovalTasks[0]) {
              handleOpenDetails(pendingApprovalTasks[0].id, "approval");
            } else {
              setActiveNav("my-tasks");
            }
          }}
          notifications={notifications}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClearNotifications={handleClearNotifications}
          onSelectNotification={handleSelectNotification}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenSettings={() => setActiveNav("settings")}
        />

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-3 py-5 sm:px-6 sm:py-6 lg:px-8">
          {activeNav === "overview" && (
            <>
              <WelcomeSection />
              <TaskInputCard onSubmitTask={handleTaskSubmitAndRun} />

              {activeTask && (
                <ActiveTaskSection
                  task={activeTask}
                  isStartingExecution={executingTaskId === activeTask.id}
                  isControlBusy={busyControlTaskId === activeTask.id}
                  showLivePreview={showActiveLivePreview}
                  onToggleLivePreview={() =>
                    setShowActiveLivePreview((prev) => !prev)
                  }
                  onOpenDetails={handleOpenDetails}
                  onDismissCompleted={() => setDismissedBannerId(activeTask.id)}
                  onPauseTask={handlePauseTask}
                  onResumeTask={handleResumeTask}
                  onStopTask={handleStopTask}
                  onResolveApproval={handleResolveApproval}
                />
              )}

              <RecentTasks
                title="Recent Tasks"
                tasks={tasks}
                isLoading={isLoadingTasks}
                activeTaskId={activeTask?.id ?? null}
                busyControlTaskId={busyControlTaskId}
                onRefresh={() => void loadTasksSummary()}
                onOpenDetails={(id) => handleOpenDetails(id, "overview")}
                onExecuteTask={handleExecuteTask}
                onPauseTask={handlePauseTask}
                onResumeTask={handleResumeTask}
                onStopTask={handleStopTask}
              />
            </>
          )}

          {activeNav === "new-task" && (
            <div className="space-y-6">
              <WelcomeSection />
              <TaskInputCard onSubmitTask={handleTaskSubmitAndRun} />
            </div>
          )}

          {activeNav === "my-tasks" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold tracking-tight text-[#FAF8F5] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                    My Tasks
                  </h2>
                  <p className="text-sm text-[#F5E6D8] drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
                    Search, filter, monitor, and inspect every automation task.
                  </p>
                </div>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="prominent"
                  lens={false}
                  onClick={() => setActiveNav("new-task")}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-[#FAF8F5]"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>New Task</span>
                </GlassButton>
              </div>

              <RecentTasks
                title="All Tasks"
                tasks={tasks}
                isLoading={isLoadingTasks}
                activeTaskId={activeTask?.id ?? null}
                busyControlTaskId={busyControlTaskId}
                onRefresh={() => void loadTasksSummary()}
                onOpenDetails={(id) => handleOpenDetails(id, "overview")}
                onExecuteTask={handleExecuteTask}
                onPauseTask={handlePauseTask}
                onResumeTask={handleResumeTask}
                onStopTask={handleStopTask}
              />
            </div>
          )}

          {activeNav === "scheduled-tasks" && (
            <SchedulesPanel
              jobs={schedules}
              isLoading={isLoadingSchedules}
              onCreateJob={handleCreateSchedule}
              onRunNow={handleRunScheduleNow}
              onToggleJob={handleToggleSchedule}
              onDeleteJob={handleDeleteSchedule}
            />
          )}

          {activeNav === "activity-history" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold tracking-tight text-[#FAF8F5] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                    Activity &amp; History
                  </h2>
                  <p className="text-sm text-[#F5E6D8] drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
                    Live Playwright stream and historical task execution records.
                  </p>
                </div>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="soft"
                  lens={false}
                  onClick={() => setActiveNav("overview")}
                  className="rounded-xl border border-white/24 bg-white/[0.12] px-4 py-2 text-sm font-medium !text-[#FAF5F0]"
                >
                  Back to Overview
                </GlassButton>
              </div>

              {activityPreviewTask ? (
                <LiveBrowserPreview
                  key={`activity-${activityPreviewTask.id}`}
                  task={activityPreviewTask}
                  isStartingExecution={
                    executingTaskId === activityPreviewTask.id
                  }
                  isControlBusy={busyControlTaskId === activityPreviewTask.id}
                  onPauseTask={handlePauseTask}
                  onResumeTask={handleResumeTask}
                  onStopTask={handleStopTask}
                />
              ) : (
                <GlassPanel
                  variant="panel"
                  preset="standard"
                  lens={false}
                  className="rounded-2xl border border-white/22 bg-[#160A07]/48 p-8 text-center text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62)] backdrop-blur-md"
                >
                  <div className="mx-auto flex max-w-md flex-col items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-white/[0.1] text-amber-200">
                      <Globe className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-medium text-[#FAF5F0]">
                      No browser session active yet.
                    </p>
                    <p className="text-xs text-[#DFCBB8]">
                      Submit &amp; Run a task on Overview to stream Chromium activity live here.
                    </p>
                  </div>
                </GlassPanel>
              )}

              <RecentTasks
                title="Execution History"
                tasks={tasks}
                isLoading={isLoadingTasks}
                activeTaskId={activeTask?.id ?? null}
                busyControlTaskId={busyControlTaskId}
                onRefresh={() => void loadTasksSummary()}
                onOpenDetails={(id) => handleOpenDetails(id, "logs")}
                onExecuteTask={handleExecuteTask}
                onPauseTask={handlePauseTask}
                onResumeTask={handleResumeTask}
                onStopTask={handleStopTask}
              />
            </div>
          )}

          {activeNav === "settings" && (
            <SettingsPanel
              healthState={healthState}
              autoOpenPreview={autoOpenPreview}
              onToggleAutoOpenPreview={handleToggleAutoOpenPreview}
              defaultHeadless={defaultHeadless}
              onToggleDefaultHeadless={handleToggleDefaultHeadless}
              totalTasksCount={tasks.length}
              totalSchedulesCount={schedules.length}
            />
          )}
        </main>
      </div>

      {modalTask && (
        <TaskDetailsView
          task={modalTask}
          initialTab={detailsModal?.initialTab ?? "overview"}
          isControlBusy={busyControlTaskId === modalTask.id}
          onClose={handleCloseDetails}
          onPauseTask={handlePauseTask}
          onResumeTask={handleResumeTask}
          onStopTask={handleStopTask}
          onResolveApproval={handleResolveApproval}
          onTaskSynced={upsertTaskAndNotify}
        />
      )}

      <NotificationToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        onSelect={handleSelectNotification}
      />
    </div>
  );
}
