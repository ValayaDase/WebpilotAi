"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { BellRing, X } from "lucide-react";
import {
  checkBackendHealth,
  clearStoredAuthToken,
  createSchedule,
  deleteSchedule,
  executeTask,
  fetchCurrentUser,
  fetchSchedules,
  fetchTaskById,
  fetchTasks,
  getStoredAuthToken,
  logoutUser,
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
  AuthUser,
  CandidateOption,
  CreateSchedulePayload,
  CreateTaskPayload,
  NotificationType,
  SavedDocumentRef,
  ScheduledJob,
  Task,
  TaskStatus,
} from "@/types/task";
import { ActiveTaskSection } from "./ActiveTaskSection";
import { AuthModal } from "./AuthModal";
import DashboardAnalytics from "./DashboardAnalytics";
import { Header, type SystemHealthState } from "./Header";
import { NotificationToastStack } from "./NotificationCenter";
import { RecentTasks } from "./RecentTasks";
import { SchedulesPanel } from "./SchedulesPanel";
import { SettingsPanel } from "./SettingsPanel";
import { NAV_ITEMS, Sidebar, type NavItemId } from "./Sidebar";
import { TaskDetailsView, type TaskDetailsTabId } from "./TaskDetailsView";
import { TaskInputCard } from "./TaskInputCard";
import { TaskApprovalBanner } from "./TaskResultBlocks";
import {
  ACTIVE_TASK_STATUSES,
  APPROVAL_TASK_STATUSES,
  getTaskShortTitle,
} from "./taskUiHelpers";
import { speakText, stopSpeaking } from "@/lib/voiceNarration";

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
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<NavItemId>("dashboard");
  const [focusTaskInputCount, setFocusTaskInputCount] = useState(0);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [healthState, setHealthState] = useState<SystemHealthState>("checking");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [schedules, setSchedules] = useState<ScheduledJob[]>([]);
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(false);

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
  const [dismissedApprovalPopupKeys, setDismissedApprovalPopupKeys] = useState<
    string[]
  >([]);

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
    const aiVoiceEnabled = useSyncExternalStore(
    subscribeLocalPref,
    () => readLocalBoolPref("webpilot.aiVoiceEnabled", false),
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
  const spokenEventsRef = useRef<Set<string>>(new Set());

  const handleToggleAutoOpenPreview = useCallback((next: boolean) => {
    writeLocalBoolPref("webpilot.autoOpenPreview", next);
  }, []);

  const handleToggleDefaultHeadless = useCallback((next: boolean) => {
    writeLocalBoolPref("webpilot.defaultHeadless", next);
  }, []);
  const handleToggleAiVoice = useCallback((next: boolean) => {
  writeLocalBoolPref("webpilot.aiVoiceEnabled", next);
  if (!next) {
    stopSpeaking();
  } else {
    speakText("AI voice narration is now turned on.", { interrupt: true });
  }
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
      const hasToken = Boolean(getStoredAuthToken());
      const [healthResult, meResult] = await Promise.allSettled([
        checkBackendHealth(),
        hasToken ? fetchCurrentUser() : Promise.resolve(null),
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

      if (meResult.status === "fulfilled" && meResult.value?.user) {
        setCurrentUser(meResult.value.user);
      } else {
        if (hasToken) {
          clearStoredAuthToken();
        }
        setCurrentUser(null);
        return;
      }

      setIsLoadingTasks(true);
      setIsLoadingSchedules(true);
      const [tasksResult, schedulesResult] = await Promise.allSettled([
        fetchTasks({ view: "summary", limit: 60 }),
        fetchSchedules(),
      ]);

      if (isCancelled) return;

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

  const handleAuthSuccess = useCallback(
    async (user: AuthUser) => {
      setCurrentUser(user);
      setIsLoadingTasks(true);
      setIsLoadingSchedules(true);
      try {
        const [tasksResult, schedulesResult] = await Promise.allSettled([
          fetchTasks({ view: "summary", limit: 60 }),
          fetchSchedules(),
        ]);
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
          setActiveTaskId(liveTask ? liveTask.id : null);
        }
        if (schedulesResult.status === "fulfilled") {
          setSchedules(schedulesResult.value.jobs);
        }
      } finally {
        setIsLoadingTasks(false);
        setIsLoadingSchedules(false);
      }
    },
    [processTaskList]
  );

  const handleLogout = useCallback(() => {
    logoutUser();
    setCurrentUser(null);
    setTasks([]);
    tasksRef.current = [];
    setSchedules([]);
    setActiveTaskId(null);
    setDetailsModal(null);
    setNotifications([]);
    setToasts([]);
    stopSpeaking();
    setActiveNav("dashboard");
  }, []);

  useEffect(() => {
    const onAuthExpired = () => {
      handleLogout();
    };
    window.addEventListener("webpilot-auth-expired", onAuthExpired);
    return () => {
      window.removeEventListener("webpilot-auth-expired", onAuthExpired);
    };
  }, [handleLogout]);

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
    if (!currentUser || !activeTask || !isActiveTaskRunning) {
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
  }, [currentUser, activeTask, isActiveTaskRunning, upsertTaskAndNotify]);

  // Tier 2 Lightweight List Sync: Poll summary list infrequently when background tasks run
  useEffect(() => {
    if (!currentUser || !anyBackgroundRunning) {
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
  }, [currentUser, anyBackgroundRunning, processTaskList]);

  //ai speaking feature
  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!aiVoiceEnabled || !activeTask) {
      if (!aiVoiceEnabled) stopSpeaking();
      return;
    }

    // 1) Approval / Missing Details par ruke toh priority se batayega
    if (
      APPROVAL_TASK_STATUSES.has(activeTask.status) &&
      activeTask.pendingApproval?.reason
    ) {
      const approvalKey = `${activeTask.id}:approval:${activeTask.pendingApproval.requestedAt ?? ""}`;
      if (!spokenEventsRef.current.has(approvalKey)) {
        spokenEventsRef.current.add(approvalKey);
        speakText(`Approval needed. ${activeTask.pendingApproval.reason}`, {
          interrupt: true,
          maxChars: 180,
        });
      }
      return;
    }

    // 2) Final short summary / error bolega (sirf ek baar per task finish)
    if (activeTask.status === "completed") {
      const summary =
        activeTask.result?.extractedData?.summary ||
        activeTask.result?.summary ||
        "Task completed.";
      const doneKey = `${activeTask.id}:completed`;
      if (!spokenEventsRef.current.has(doneKey)) {
        spokenEventsRef.current.add(doneKey);
        speakText(`Task finished. ${summary}`, {
          interrupt: true,
          maxChars: 240,
        });
      }
      return;
    }

    if (activeTask.status === "failed" && activeTask.error) {
      const errKey = `${activeTask.id}:failed`;
      if (!spokenEventsRef.current.has(errKey)) {
        spokenEventsRef.current.add(errKey);
        speakText(`Task could not finish. ${activeTask.error}`, {
          interrupt: true,
          maxChars: 180,
        });
      }
      return;
    }

    // 3) Sirf active running/planning steps par clean step label bolega
    if (
      activeTask.status === "running" ||
      activeTask.status === "planning"
    ) {
      const stepText =
        activeTask.progress?.currentStepLabel ||
        activeTask.logs?.[activeTask.logs.length - 1]?.message ||
        "";
      if (stepText) {
        const stepKey = `${activeTask.id}:step:${stepText}`;
        if (!spokenEventsRef.current.has(stepKey)) {
          spokenEventsRef.current.add(stepKey);
          speakText(stepText, { interrupt: true, maxChars: 140 });
        }
      }
    }
  }, [aiVoiceEnabled, activeTask]);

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

        setActiveNav("tasks");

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
      setActiveNav("tasks");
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
        uploadedDocuments?: Record<string, SavedDocumentRef> | null;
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
          ...(options?.uploadedDocuments
            ? { uploadedDocuments: options.uploadedDocuments }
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
        setActiveNav("tasks");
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
  const isAuthenticated = Boolean(currentUser);

  const handleCreateTaskRedirect = useCallback(() => {
    if (!isAuthenticated) {
      setIsAuthModalOpen(true);
      return;
    }
    setActiveNav("tasks");
    setFocusTaskInputCount((count) => count + 1);
  }, [isAuthenticated]);

  const activeApprovalPopupTask = useMemo(() => {
    if (!isAuthenticated || detailsModal) return null;
    const candidate = pendingApprovalTasks[0];
    if (!candidate?.pendingApproval) return null;
    const key = `${candidate.id}:${candidate.pendingApproval.requestedAt ?? ""}`;
    if (dismissedApprovalPopupKeys.includes(key)) return null;
    return candidate;
  }, [
    isAuthenticated,
    detailsModal,
    pendingApprovalTasks,
    dismissedApprovalPopupKeys,
  ]);

  const activeApprovalPopupTitle =
    activeApprovalPopupTask?.pendingApproval?.approvalKind === "provide_details"
      ? "Agent Needs Information or Documents"
      : activeApprovalPopupTask?.pendingApproval?.approvalKind === "select_option"
        ? "Choose an Option to Continue"
        : "Approval Needed Before Final Action";

  const modalTask = useMemo(
    () =>
      detailsModal
        ? tasks.find((t) => t.id === detailsModal.taskId) ?? null
        : null,
    [detailsModal, tasks]
  );

  return (
    <div className="relative flex min-h-screen bg-[#FAF4EC] text-[#2D1A10]">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={(nav) => {
          if (!isAuthenticated && nav !== "dashboard") {
            setIsAuthModalOpen(true);
            return;
          }
          setActiveNav(nav);
        }}
        isAuthenticated={isAuthenticated}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        activeCount={activeTasksCount}
        pendingApprovalCount={pendingApprovalTasks.length}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={activeNavItem.label}
          healthState={healthState}
          currentUser={currentUser}
          onOpenLogin={() => setIsAuthModalOpen(true)}
          onLogout={handleLogout}
          pendingApprovalCount={pendingApprovalTasks.length}
          showCreateButton={activeNav !== "tasks"}
          onQuickCreateTask={handleCreateTaskRedirect}
          onReviewApprovals={() => {
            if (!isAuthenticated) {
              setIsAuthModalOpen(true);
              return;
            }
            if (pendingApprovalTasks[0]) {
              handleOpenDetails(pendingApprovalTasks[0].id, "approval");
            } else {
              setActiveNav("tasks");
            }
          }}
          notifications={notifications}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClearNotifications={handleClearNotifications}
          onSelectNotification={handleSelectNotification}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenSettings={() => {
            if (!isAuthenticated) {
              setIsAuthModalOpen(true);
              return;
            }
            setActiveNav("settings");
          }}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 py-5 sm:px-6 sm:py-6">
          {activeNav === "dashboard" && (
            <DashboardAnalytics
              tasks={tasks}
              schedules={schedules}
              isAuthenticated={isAuthenticated}
              onOpenLogin={() => setIsAuthModalOpen(true)}
              onCreateTask={handleCreateTaskRedirect}
              onGoToTasks={() => setActiveNav("tasks")}
              onGoToSchedules={() => setActiveNav("scheduled-tasks")}
              onOpenTaskDetails={(task) => handleOpenDetails(task.id, "overview")}
              onReviewApproval={(task) => handleOpenDetails(task.id, "approval")}
            />
          )}

          {activeNav === "tasks" && (
            <div className="space-y-6">
              <TaskInputCard
                isAuthenticated={isAuthenticated}
                savedProfile={currentUser?.profile ?? null}
                onOpenProfileSettings={() => setActiveNav("settings")}
                focusTrigger={focusTaskInputCount}
                onSubmitTask={handleTaskSubmitAndRun}
              />

              {activeTask && (
                <ActiveTaskSection
                  task={activeTask}
                  isStartingExecution={executingTaskId === activeTask.id}
                  isControlBusy={busyControlTaskId === activeTask.id}
                  showLivePreview={showActiveLivePreview}
                  onToggleLivePreview={() =>
                    setShowActiveLivePreview((prev) => !prev)
                  }
                  onOpenDetails={(id) => handleOpenDetails(id, "overview")}
                  onDismissCompleted={() => setDismissedBannerId(activeTask.id)}
                  onPauseTask={handlePauseTask}
                  onResumeTask={handleResumeTask}
                  onStopTask={handleStopTask}
                  onResolveApproval={handleResolveApproval}
                />
              )}

              <RecentTasks
                title="All Tasks"
                tasks={tasks}
                isLoading={isLoadingTasks}
                isAuthenticated={isAuthenticated}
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
              isAuthenticated={isAuthenticated}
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
                  <h2 className="text-2xl font-bold tracking-tight text-[#2D1A10]">
                    Task History
                  </h2>
                  <p className="text-[14px] text-[#7A5C47]">
                    Review past tasks, inspect what WebPilot found, or check activity notes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("dashboard")}
                  className="wp-btn-cream rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[13px] font-semibold text-[#4A2B18] cursor-pointer"
                >
                  Back to Dashboard
                </button>
              </div>

              <RecentTasks
                title="Past Runs & Logs"
                tasks={tasks}
                isLoading={isLoadingTasks}
                isAuthenticated={isAuthenticated}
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
              isAuthenticated={isAuthenticated}
              currentUser={currentUser}
              onUserUpdated={setCurrentUser}
              autoOpenPreview={autoOpenPreview}
              onToggleAutoOpenPreview={handleToggleAutoOpenPreview}
              defaultHeadless={defaultHeadless}
              onToggleDefaultHeadless={handleToggleDefaultHeadless}
              totalTasksCount={tasks.length}
              totalSchedulesCount={schedules.length}
              aiVoiceEnabled={aiVoiceEnabled}
              onToggleAiVoice={handleToggleAiVoice}
            />
          )}
        </main>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={(user) => void handleAuthSuccess(user)}
      />

      {/* Automatic Centered Popup Modal for Missing Details, Document Uploads & Approvals */}
      {activeApprovalPopupTask && activeApprovalPopupTask.pendingApproval && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Action or details required"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D1A10]/65 p-3 sm:p-5"
        >
          <div className="wp-surface wp-animate-enter flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[2rem] border border-[#D8BE9F] bg-[#FDFBF8] text-[#2D1A10] shadow-2xl">
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#4A2B18] via-[#6B3E23] to-[#834F2D] px-6 py-4 text-[#FDFBF8]">
              <div className="flex items-start gap-3 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FDFBF8]/20 text-[#FFEBD4]">
                  <BellRing className="h-5 w-5 wp-animate-bell" />
                </span>
                <div className="min-w-0">
                  <p className="text-[16px] font-bold tracking-tight text-[#FDFBF8]">
                    {activeApprovalPopupTitle}
                  </p>
                  <p className="mt-0.5 truncate text-[12.5px] text-[#F3DFCA]">
                    {getTaskShortTitle(activeApprovalPopupTask)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const key = `${activeApprovalPopupTask.id}:${activeApprovalPopupTask.pendingApproval?.requestedAt ?? ""}`;
                  setDismissedApprovalPopupKeys((prev) =>
                    prev.includes(key) ? prev : [...prev, key]
                  );
                }}
                aria-label="Handle later"
                title="Minimize for now"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3A2215] text-[#FAF4EC] hover:bg-[#52301D] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <TaskApprovalBanner
                task={activeApprovalPopupTask}
                isBusy={busyControlTaskId === activeApprovalPopupTask.id}
                onResolveApproval={handleResolveApproval}
              />
            </div>
          </div>
        </div>
      )}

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
