import crypto from "node:crypto";
import ScheduledJob from "../models/ScheduledJob.js";
import Task from "../models/Task.js";
import { isDatabaseConnected } from "../config/db.js";
import { executeTaskWithBrowser } from "./agentOrchestrator.js";

const inMemoryJobs = [];
let schedulerTimer = null;
const activeRunningJobs = new Set();

/**
 * Computes the next scheduled Date based on frequency, dayOfWeek (0-6), and timeOfDay ("HH:MM").
 */
export function computeNextRunAt({
  frequency = "weekly",
  dayOfWeek = 1,
  timeOfDay = "09:00",
  fromDate = new Date(),
}) {
  const [rawHours = "9", rawMinutes = "0"] = String(timeOfDay).split(":");
  const hours = Math.min(23, Math.max(0, Number(rawHours) || 0));
  const minutes = Math.min(59, Math.max(0, Number(rawMinutes) || 0));

  const next = new Date(fromDate);
  next.setSeconds(0, 0);

  if (frequency === "hourly") {
    next.setMinutes(minutes);
    if (next <= fromDate) {
      next.setHours(next.getHours() + 1);
    }
    return next;
  }

  if (frequency === "daily") {
    next.setHours(hours, minutes, 0, 0);
    if (next <= fromDate) {
      next.setDate(next.getDate() + 1);
    }
    return next;
  }

  // Weekly (default)
  const targetDay = Math.min(6, Math.max(0, Number(dayOfWeek) || 0));
  next.setHours(hours, minutes, 0, 0);
  const currentDay = next.getDay();
  let daysUntil = (targetDay - currentDay + 7) % 7;
  if (daysUntil === 0 && next <= fromDate) {
    daysUntil = 7;
  }
  next.setDate(next.getDate() + daysUntil);
  return next;
}

export async function listScheduledJobs(userId = null) {
  if (isDatabaseConnected()) {
    const filter = userId ? { userId } : {};
    const docs = await ScheduledJob.find(filter).sort({ createdAt: -1 }).exec();
    return docs.map((doc) => doc.toJSON());
  }
  return userId
    ? inMemoryJobs.filter((item) => item.userId === userId)
    : [...inMemoryJobs];
}

export async function createScheduledJob(payload) {
  const jobId = `job_${crypto.randomUUID()}`;
  const frequency = payload.frequency || "weekly";
  const dayOfWeek = payload.dayOfWeek ?? 1;
  const timeOfDay = payload.timeOfDay || "09:00";
  const userId = payload.userId ?? null;
  const nextRunAt = computeNextRunAt({ frequency, dayOfWeek, timeOfDay });

  if (isDatabaseConnected()) {
    const created = await ScheduledJob.create({
      jobId,
      userId,
      name: payload.name.trim(),
      instruction: payload.instruction.trim(),
      preferences: payload.preferences ?? {},
      frequency,
      dayOfWeek,
      timeOfDay,
      enabled: payload.enabled ?? true,
      headless: payload.headless ?? true,
      nextRunAt,
    });
    return created.toJSON();
  }

  const job = {
    id: jobId,
    userId,
    name: payload.name.trim(),
    instruction: payload.instruction.trim(),
    preferences: payload.preferences ?? {},
    frequency,
    dayOfWeek,
    timeOfDay,
    enabled: payload.enabled ?? true,
    headless: payload.headless ?? true,
    lastRunAt: null,
    nextRunAt: nextRunAt.toISOString(),
    lastTaskId: null,
    createdAt: new Date().toISOString(),
  };
  inMemoryJobs.unshift(job);
  return job;
}

export async function updateScheduledJob(jobId, updates, userId = null) {
  if (isDatabaseConnected()) {
    const filter = userId ? { jobId, userId } : { jobId };
    const doc = await ScheduledJob.findOne(filter).exec();
    if (!doc) return null;

    if (typeof updates.enabled === "boolean") {
      doc.enabled = updates.enabled;
    }
    if (typeof updates.headless === "boolean") {
      doc.headless = updates.headless;
    }
    await doc.save();
    return doc.toJSON();
  }

  const job = inMemoryJobs.find(
    (item) => item.id === jobId && (!userId || item.userId === userId)
  );
  if (!job) return null;
  if (typeof updates.enabled === "boolean") job.enabled = updates.enabled;
  if (typeof updates.headless === "boolean") job.headless = updates.headless;
  return job;
}

export async function deleteScheduledJob(jobId, userId = null) {
  if (isDatabaseConnected()) {
    const filter = userId ? { jobId, userId } : { jobId };
    const res = await ScheduledJob.deleteOne(filter).exec();
    return res.deletedCount > 0;
  }
  const index = inMemoryJobs.findIndex(
    (item) => item.id === jobId && (!userId || item.userId === userId)
  );
  if (index === -1) return false;
  inMemoryJobs.splice(index, 1);
  return true;
}

/**
 * Fires a scheduled job: creates a Task record and executes it via Agent Orchestrator.
 */
export async function triggerScheduledJob(
  jobId,
  { wait = false, userId = null } = {}
) {
  if (activeRunningJobs.has(jobId)) {
    const err = new Error("This scheduled job is already running.");
    err.status = 409;
    throw err;
  }

  let jobDoc = null;
  let jobData = null;

  if (isDatabaseConnected()) {
    const filter = userId ? { jobId, userId } : { jobId };
    jobDoc = await ScheduledJob.findOne(filter).exec();
    if (!jobDoc) return null;
    jobData = jobDoc.toObject();
  } else {
    jobData =
      inMemoryJobs.find(
        (item) => item.id === jobId && (!userId || item.userId === userId)
      ) ?? null;
    if (!jobData) return null;
  }

  const taskId = `task_${crypto.randomUUID()}`;
  const now = new Date();
  const nextRunAt = computeNextRunAt({
    frequency: jobData.frequency,
    dayOfWeek: jobData.dayOfWeek,
    timeOfDay: jobData.timeOfDay,
    fromDate: now,
  });

  if (isDatabaseConnected() && jobDoc) {
    const taskDoc = await Task.create({
      taskId,
      userId: jobDoc.userId ?? userId ?? null,
      instruction: jobDoc.instruction,
      status: "pending",
      preferences: jobDoc.preferences ?? {},
      logs: [
        {
          message: `Triggered by scheduled job "${jobDoc.name}" (${jobDoc.frequency}).`,
          timestamp: now,
        },
      ],
    });

    jobDoc.lastRunAt = now;
    jobDoc.nextRunAt = nextRunAt;
    jobDoc.lastTaskId = taskId;
    await jobDoc.save();

    const persistUpdate = async ({
      status,
      understanding,
      plan,
      progress,
      result,
      pendingApproval,
      error,
      logMessage,
    }) => {
      if (status !== undefined) taskDoc.status = status;
      if (understanding !== undefined) taskDoc.understanding = understanding;
      if (plan !== undefined) taskDoc.plan = plan;
      if (progress !== undefined) {
        taskDoc.progress = progress;
        taskDoc.markModified("progress");
      }
      if (result !== undefined) {
        taskDoc.result = result;
        taskDoc.markModified("result");
      }
      if (pendingApproval !== undefined) {
        taskDoc.pendingApproval = pendingApproval;
        taskDoc.markModified("pendingApproval");
      }
      if (error !== undefined) taskDoc.error = error;
      if (logMessage) {
        taskDoc.logs.push({ message: logMessage, timestamp: new Date() });
      }
      await taskDoc.save();
      return taskDoc.toJSON();
    };

    const runPromise = (async () => {
      activeRunningJobs.add(jobId);
      try {
        return await executeTaskWithBrowser(
          { ...taskDoc.toJSON(), preferences: jobDoc.preferences ?? {} },
          persistUpdate,
          { headless: Boolean(jobDoc.headless), maxCycles: 26 }
        );
      } finally {
        activeRunningJobs.delete(jobId);
      }
    })();

    if (wait) {
      const completedTask = await runPromise;
      return { job: jobDoc.toJSON(), task: completedTask };
    }

    runPromise.catch((err) => {
      console.error(`[Scheduler] Job ${jobId} execution failed:`, err.message);
    });

    return { job: jobDoc.toJSON(), task: taskDoc.toJSON() };
  }

  // In-memory fallback (still executes task via browser when triggered)
  jobData.lastRunAt = now.toISOString();
  jobData.nextRunAt = nextRunAt.toISOString();
  jobData.lastTaskId = taskId;

  const taskRecord = {
    id: taskId,
    userId: jobData.userId ?? userId ?? null,
    instruction: jobData.instruction,
    status: "pending",
    preferences: jobData.preferences ?? {},
    logs: [
      {
        message: `Triggered by scheduled job "${jobData.name}" (${jobData.frequency}).`,
        timestamp: now.toISOString(),
      },
    ],
    createdAt: now.toISOString(),
  };

  const persistMemUpdate = async ({
    status,
    understanding,
    plan,
    progress,
    result,
    pendingApproval,
    error,
    logMessage,
  }) => {
    if (status !== undefined) taskRecord.status = status;
    if (understanding !== undefined) taskRecord.understanding = understanding;
    if (plan !== undefined) taskRecord.plan = plan;
    if (progress !== undefined) taskRecord.progress = progress;
    if (result !== undefined) taskRecord.result = result;
    if (pendingApproval !== undefined) taskRecord.pendingApproval = pendingApproval;
    if (error !== undefined) taskRecord.error = error;
    if (logMessage) {
      taskRecord.logs.push({ message: logMessage, timestamp: new Date().toISOString() });
    }
    return { ...taskRecord };
  };

  const memRunPromise = (async () => {
    activeRunningJobs.add(jobId);
    try {
      return await executeTaskWithBrowser(taskRecord, persistMemUpdate, {
        headless: Boolean(jobData.headless),
        maxCycles: 26,
      });
    } finally {
      activeRunningJobs.delete(jobId);
    }
  })();

  if (wait) {
    const completedTask = await memRunPromise;
    return { job: jobData, task: completedTask };
  }

  memRunPromise.catch((err) => {
    console.error(`[Scheduler] In-memory job ${jobId} failed:`, err.message);
  });

  return { job: jobData, task: taskRecord };
}

/**
 * Checks tasks in "pending_form_approval" status and logs periodic reminders
 * when no human response has been received within reminderIntervalMinutes.
 */
export async function processPendingApprovalReminders(now = new Date()) {
  if (!isDatabaseConnected()) return 0;

  const pendingTasks = await Task.find({
    status: { $in: ["pending_form_approval", "awaiting_approval"] },
  }).exec();

  let remindedCount = 0;

  for (const taskDoc of pendingTasks) {
    const approval = taskDoc.pendingApproval;
    if (!approval || approval.decision !== "pending") continue;

    const intervalMinutes =
      typeof approval.reminderIntervalMinutes === "number" &&
      approval.reminderIntervalMinutes > 0
        ? approval.reminderIntervalMinutes
        : 15;

    const referenceIso = approval.lastReminderAt || approval.requestedAt;
    const referenceMs = referenceIso ? new Date(referenceIso).getTime() : 0;
    const elapsedMs = now.getTime() - referenceMs;

    if (elapsedMs >= intervalMinutes * 60_000) {
      const nextCount = (Number(approval.reminderCount) || 0) + 1;
      taskDoc.pendingApproval = {
        ...approval,
        reminderCount: nextCount,
        lastReminderAt: now.toISOString(),
      };
      taskDoc.markModified("pendingApproval");
      taskDoc.logs.push({
        message: `Reminder #${nextCount}: Task is still waiting in pending form approval (${approval.reason}).`,
        timestamp: now,
      });
      await taskDoc.save();
      remindedCount += 1;
    }
  }

  return remindedCount;
}

async function checkDueJobs() {
  try {
    if (!isDatabaseConnected()) return;
    const now = new Date();
    const dueJobs = await ScheduledJob.find({
      enabled: true,
      nextRunAt: { $lte: now },
    }).exec();

    for (const job of dueJobs) {
      if (!activeRunningJobs.has(job.jobId)) {
        console.log(`[Scheduler] Firing due job: ${job.name} (${job.jobId})`);
        await triggerScheduledJob(job.jobId, { wait: false });
      }
    }

    const reminded = await processPendingApprovalReminders(now);
    if (reminded > 0) {
      console.log(
        `[Reminder] Logged approval reminder for ${reminded} pending task(s).`
      );
    }
  } catch (error) {
    console.error("[Scheduler] Error checking due jobs:", error.message);
  }
}

/**
 * Starts the background interval that checks for due weekly/daily/hourly jobs every 60s.
 */
export function startScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(checkDueJobs, 60_000);
  schedulerTimer.unref();
  console.log("[Scheduler] Background job scheduler started (60s interval).");
}

