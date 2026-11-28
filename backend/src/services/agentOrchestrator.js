import { understandTask } from "./taskUnderstandingService.js";
import { createTaskPlan } from "./taskPlannerService.js";
import {
  closePausedBrowserSession,
  runObserveDecideActVerifyLoop,
} from "./agentLoopService.js";
import { extractStructuredData } from "./dataExtractorService.js";

/**
 * Orchestrates the lifecycle of a task:
 * pending -> planning (understand + plan) -> planned (or failed).
 * Future steps will continue from "planned" -> "running" -> "completed" using MCP browser tools.
 *
 * @param {{ id: string, instruction: string, preferences?: Record<string, unknown> }} task
 * @param {(updates: {
 *   status?: string,
 *   understanding?: Record<string, unknown> | null,
 *   plan?: Record<string, unknown> | null,
 *   error?: string | null,
 *   logMessage?: string
 * }) => Promise<Record<string, unknown>>} persistUpdate
 */
export async function orchestrateTask(task, persistUpdate) {
  let latestTask = await persistUpdate({
    status: "planning",
    error: null,
    logMessage: "Agent orchestration started.",
  });

  try {
    // 1. Understand the user's natural-language instruction
    const understandingResult = await understandTask(
      task.instruction,
      task.preferences ?? {}
    );

    latestTask = await persistUpdate({
      understanding: understandingResult.structured,
      logMessage: `Task understood (${understandingResult.structured.taskType}).`,
    });

    // 2. Build an ordered execution plan from the structured understanding
    const planResult = await createTaskPlan(understandingResult);

    latestTask = await persistUpdate({
      plan: planResult.plan,
      status: "planned",
      logMessage: `Execution plan created with ${planResult.plan.steps.length} steps.`,
    });

    return latestTask;
  } catch (error) {
    await persistUpdate({
      status: "failed",
      error: error.message || "Orchestration failed.",
      logMessage: `Orchestration failed: ${error.message || "Unknown error"}`,
    });

    throw error;
  }
}

/**
 * Runs planning (if not already planned) and executes the task in Chromium
 * using the Observe -> Decide -> Act -> Verify loop.
 */
export async function executeTaskWithBrowser(task, persistUpdate, options = {}) {
  let workingTask = task;

  if (!workingTask.understanding || !workingTask.plan) {
    workingTask = await orchestrateTask(workingTask, persistUpdate);
  }

  await persistUpdate({
    status: "running",
    error: null,
    logMessage: options.approvedAction
      ? "Resuming browser execution after human approval."
      : "Starting browser execution (Observe -> Decide -> Act -> Verify).",
  });

  try {
    const loopResult = await runObserveDecideActVerifyLoop(workingTask, {
      headless: options.headless ?? false,
      maxCycles: options.maxCycles ?? 20,
      approvedAction: options.approvedAction ?? null,
      approvedReason: options.approvedReason ?? "",
      previousCycles: options.previousCycles ?? [],
      onCycleLog: async (message) => {
        await persistUpdate({ logMessage: message });
      },
    });

    const { observations, pendingApproval, ...publicLoopResult } = loopResult;

    if (
      loopResult.status === "pending_form_approval" ||
      loopResult.status === "awaiting_approval"
    ) {
      return persistUpdate({
        status: "pending_form_approval",
        pendingApproval,
        result: {
          ...publicLoopResult,
          extractedData: null,
        },
        error: null,
        logMessage: `Pending form/checkout approval: ${pendingApproval.reason}`,
      });
    }

    let extractedData = null;

    if (loopResult.status === "completed") {
      try {
        const extraction = await extractStructuredData({
          instruction: workingTask.instruction,
          preferences: workingTask.preferences ?? {},
          observations,
          rawSummary: loopResult.summary,
        });
        extractedData = extraction.extractedData;

        await persistUpdate({
          logMessage: `Extracted and validated ${extractedData.totalFound} structured item(s).`,
        });
      } catch (extractError) {
        await persistUpdate({
          logMessage: `Data extraction skipped: ${extractError.message}`,
        });
      }
    }

    const finalTask = await persistUpdate({
      status: loopResult.status,
      pendingApproval: options.approvedAction ? workingTask.pendingApproval : null,
      result: {
        ...publicLoopResult,
        extractedData,
      },
      error: loopResult.status === "failed" ? loopResult.summary : null,
      logMessage: `Browser execution finished with status: ${loopResult.status}.`,
    });

    return finalTask;
  } catch (error) {
    await persistUpdate({
      status: "failed",
      error: error.message || "Browser execution failed.",
      logMessage: `Browser execution failed: ${error.message || "Unknown error"}`,
    });
    throw error;
  }
}

/**
 * Resolves a pending human approval request:
 * - If rejected: marks task as failed and logs rejection.
 * - If approved: marks approval as approved and resumes browser execution.
 */
export async function resolveTaskApproval(
  task,
  { approved, comment = "" },
  persistUpdate,
  options = {}
) {
  if (
    (task.status !== "pending_form_approval" &&
      task.status !== "awaiting_approval") ||
    !task.pendingApproval
  ) {
    const error = new Error(
      "Task is not currently in pending form approval status."
    );
    error.status = 400;
    throw error;
  }

  const resolvedApproval = {
    ...task.pendingApproval,
    decision: approved ? "approved" : "rejected",
    comment: comment.trim() || null,
    resolvedAt: new Date().toISOString(),
  };

  if (!approved) {
    await closePausedBrowserSession(task.id);
    return persistUpdate({
      status: "failed",
      pendingApproval: resolvedApproval,
      error: `Sensitive action rejected by user${comment ? `: ${comment}` : "."}`,
      logMessage: `Human approval rejected${comment ? `: ${comment}` : "."}`,
    });
  }

  const updatedTask = await persistUpdate({
    pendingApproval: resolvedApproval,
    logMessage: `Human approval granted for ${resolvedApproval.action.tool}. Resuming execution.`,
  });

  return executeTaskWithBrowser(
    { ...updatedTask, preferences: task.preferences ?? updatedTask.preferences },
    persistUpdate,
    {
      headless: options.headless ?? false,
      approvedAction: resolvedApproval.action,
      approvedReason: resolvedApproval.reason ?? "",
      previousCycles: task.result?.cycles ?? [],
    }
  );
}