import mongoose from "mongoose";

export const TASK_STATUSES = [
  "pending",
  "planning",
  "planned",
  "running",
  "paused",
  "pending_form_approval",
  "awaiting_approval",
  "completed",
  "stopped",
  "failed",
];

const taskLogSchema = new mongoose.Schema(
  {
    message: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    taskId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: String,
      default: null,
      index: true,
    },
    instruction: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: "pending",
    },
    preferences: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    understanding: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    plan: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    result: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    pendingApproval: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    progress: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    logs: {
      type: [taskLogSchema],
      default: [],
    },
    error: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

taskSchema.index({ status: 1, createdAt: -1 });
taskSchema.index({ userId: 1, createdAt: -1 });

function maskPreferencesCredentials(preferences = {}) {
  const safePrefs = { ...(preferences ?? {}) };
  if (safePrefs.testAccount && typeof safePrefs.testAccount === "object") {
    safePrefs.testAccount = {
      ...safePrefs.testAccount,
      password: safePrefs.testAccount.password ? "***" : "",
    };
  }
  if (Array.isArray(safePrefs.testAccounts)) {
    safePrefs.testAccounts = safePrefs.testAccounts.map((acct) =>
      acct && typeof acct === "object"
        ? {
            ...acct,
            password: acct.password ? "***" : "",
          }
        : acct
    );
  }
  if (
    safePrefs.uploadedDocuments &&
    typeof safePrefs.uploadedDocuments === "object"
  ) {
    const cleanDocs = {};
    for (const [k, doc] of Object.entries(safePrefs.uploadedDocuments)) {
      if (doc && typeof doc === "object") {
        cleanDocs[k] = {
          docId: doc.docId,
          originalName: doc.originalName,
          uploadedAt: doc.uploadedAt,
        };
      }
    }
    safePrefs.uploadedDocuments = cleanDocs;
  }
  return safePrefs;
}

taskSchema.set("toJSON", {
  transform(_doc, ret) {
    const safePrefs = maskPreferencesCredentials(ret.preferences);

    return {
      id: ret.taskId,
      userId: ret.userId ?? null,
      instruction: ret.instruction,
      status: ret.status,
      preferences: safePrefs,
      understanding: ret.understanding ?? null,
      plan: ret.plan ?? null,
      result: ret.result ?? null,
      pendingApproval: ret.pendingApproval ?? null,
      progress: ret.progress ?? null,
      logs: ret.logs ?? [],
      error: ret.error ?? null,
      createdAt: ret.createdAt,
      updatedAt: ret.updatedAt,
    };
  },
});

export function toTaskSummaryJson(taskObj) {
  const safePrefs = maskPreferencesCredentials(taskObj.preferences);

  const rawLogs = Array.isArray(taskObj.logs) ? taskObj.logs : [];
  const rawResult = taskObj.result ?? null;
  const rawExtracted = rawResult?.extractedData ?? null;

  return {
    id: taskObj.id ?? taskObj.taskId,
    userId: taskObj.userId ?? null,
    instruction: taskObj.instruction,
    status: taskObj.status,
    preferences: safePrefs,
    understanding: taskObj.understanding ?? null,
    plan: taskObj.plan ?? null,
    pendingApproval: taskObj.pendingApproval ?? null,
    progress: taskObj.progress ?? null,
    logsCount: rawLogs.length,
    logs: rawLogs.slice(-4),
    result: rawResult
      ? {
          status: rawResult.status,
          summary: rawResult.summary ?? "",
          totalCycles: rawResult.totalCycles ?? 0,
          recoveryAttempts: rawResult.recoveryAttempts ?? 0,
          cyclesCount: Array.isArray(rawResult.cycles) ? rawResult.cycles.length : 0,
          cycles: [],
          extractedData: rawExtracted
            ? {
                ...rawExtracted,
                items: Array.isArray(rawExtracted.items)
                  ? rawExtracted.items.slice(0, 6)
                  : [],
              }
            : null,
        }
      : null,
    error: taskObj.error ?? null,
    createdAt: taskObj.createdAt,
    updatedAt: taskObj.updatedAt,
  };
}

const Task = mongoose.models.Task || mongoose.model("Task", taskSchema);

export default Task;