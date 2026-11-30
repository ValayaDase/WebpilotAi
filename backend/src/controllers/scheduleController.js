import { SCHEDULE_FREQUENCIES } from "../models/ScheduledJob.js";
import {
  createScheduledJob,
  deleteScheduledJob,
  listScheduledJobs,
  triggerScheduledJob,
  updateScheduledJob,
} from "../services/schedulerService.js";

export async function getSchedules(req, res, next) {
  try {
    const jobs = await listScheduledJobs(req.user.id);
    return res.status(200).json({
      success: true,
      count: jobs.length,
      jobs,
    });
  } catch (error) {
    return next(error);
  }
}

export async function createSchedule(req, res, next) {
  try {
    const {
      name,
      instruction,
      preferences,
      frequency = "weekly",
      dayOfWeek = 1,
      timeOfDay = "09:00",
      enabled = true,
      headless = true,
    } = req.body ?? {};

    if (typeof name !== "string" || name.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Job name must be a non-empty string.",
      });
    }

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    if (!SCHEDULE_FREQUENCIES.includes(frequency)) {
      return res.status(400).json({
        success: false,
        message: `Frequency must be one of: ${SCHEDULE_FREQUENCIES.join(", ")}.`,
      });
    }

    const job = await createScheduledJob({
      userId: req.user.id,
      name,
      instruction,
      preferences:
        preferences && typeof preferences === "object" && !Array.isArray(preferences)
          ? preferences
          : {},
      frequency,
      dayOfWeek: Number(dayOfWeek),
      timeOfDay: String(timeOfDay),
      enabled: Boolean(enabled),
      headless: Boolean(headless),
    });

    return res.status(201).json({
      success: true,
      message: "Scheduled job created successfully.",
      job,
    });
  } catch (error) {
    return next(error);
  }
}

export async function patchSchedule(req, res, next) {
  try {
    const updated = await updateScheduledJob(
      req.params.id,
      req.body ?? {},
      req.user.id
    );
    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Scheduled job not found.",
      });
    }

    return res.status(200).json({
      success: true,
      job: updated,
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeSchedule(req, res, next) {
  try {
    const deleted = await deleteScheduledJob(req.params.id, req.user.id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Scheduled job not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Scheduled job deleted.",
    });
  } catch (error) {
    return next(error);
  }
}

export async function runScheduleNow(req, res, next) {
  try {
    const wait = req.body?.wait === true;
    const outcome = await triggerScheduledJob(req.params.id, {
      wait,
      userId: req.user.id,
    });

    if (!outcome) {
      return res.status(404).json({
        success: false,
        message: "Scheduled job not found.",
      });
    }

    return res.status(wait ? 200 : 202).json({
      success: true,
      message: wait
        ? "Scheduled job executed."
        : "Scheduled job fired and running in background.",
      ...outcome,
    });
  } catch (error) {
    return next(error);
  }
}

