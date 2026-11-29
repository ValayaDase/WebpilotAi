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

taskSchema.set("toJSON", {
  transform(_doc, ret) {
    const safePrefs = { ...(ret.preferences ?? {}) };
    if (safePrefs.testAccount && typeof safePrefs.testAccount === "object") {
      safePrefs.testAccount = {
        ...safePrefs.testAccount,
        password: safePrefs.testAccount.password ? "***" : "",
      };
    }

    return {
      id: ret.taskId,
      instruction: ret.instruction,
      status: ret.status,
      preferences: safePrefs,
      understanding: ret.understanding ?? null,
      plan: ret.plan ?? null,
      result: ret.result ?? null,
      pendingApproval: ret.pendingApproval ?? null,
      logs: ret.logs ?? [],
      error: ret.error ?? null,
      createdAt: ret.createdAt,
      updatedAt: ret.updatedAt,
    };
  },
});

const Task = mongoose.models.Task || mongoose.model("Task", taskSchema);

export default Task;