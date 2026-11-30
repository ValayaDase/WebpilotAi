import mongoose from "mongoose";

export const SCHEDULE_FREQUENCIES = ["weekly", "daily", "hourly"];

const scheduledJobSchema = new mongoose.Schema(
  {
    jobId: {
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
    name: {
      type: String,
      required: true,
      trim: true,
    },
    instruction: {
      type: String,
      required: true,
      trim: true,
    },
    preferences: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    frequency: {
      type: String,
      enum: SCHEDULE_FREQUENCIES,
      default: "weekly",
    },
    dayOfWeek: {
      type: Number,
      min: 0,
      max: 6,
      default: 1, // Monday
    },
    timeOfDay: {
      type: String,
      default: "09:00",
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    headless: {
      type: Boolean,
      default: true,
    },
    lastRunAt: {
      type: Date,
      default: null,
    },
    nextRunAt: {
      type: Date,
      required: true,
    },
    lastTaskId: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

scheduledJobSchema.index({ userId: 1, createdAt: -1 });

scheduledJobSchema.set("toJSON", {
  transform(_doc, ret) {
    const safePrefs = { ...(ret.preferences ?? {}) };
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

    return {
      id: ret.jobId,
      userId: ret.userId ?? null,
      name: ret.name,
      instruction: ret.instruction,
      preferences: safePrefs,
      frequency: ret.frequency,
      dayOfWeek: ret.dayOfWeek,
      timeOfDay: ret.timeOfDay,
      enabled: ret.enabled,
      headless: ret.headless,
      lastRunAt: ret.lastRunAt,
      nextRunAt: ret.nextRunAt,
      lastTaskId: ret.lastTaskId,
      createdAt: ret.createdAt,
      updatedAt: ret.updatedAt,
    };
  },
});

const ScheduledJob =
  mongoose.models.ScheduledJob ||
  mongoose.model("ScheduledJob", scheduledJobSchema);

export default ScheduledJob;

