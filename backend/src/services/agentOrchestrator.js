import { understandTask } from "./taskUnderstandingService.js";
import { createTaskPlan } from "./taskPlannerService.js";
import {
  acquireTaskControlAbort,
  clearTaskControlSignal,
  closePausedBrowserSession,
  getTaskControlSignal,
  hasPausedUserSession,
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
  clearTaskControlSignal(task.id);

  let latestTask = await persistUpdate({
    status: "planning",
    error: null,
    progress: {
      phase: "planning",
      currentStepIndex: 0,
      totalSteps: 0,
      completedSteps: 0,
      currentStepLabel: "Understanding request and designing execution plan...",
      currentUrl: null,
      cycle: 0,
      maxCycles: 0,
      completedSources: 0,
      failedSources: 0,
      partialItemsCount: 0,
      updatedAt: new Date().toISOString(),
    },
    logMessage: "Agent orchestration started.",
  });

  const { signal: planSignal, release } = acquireTaskControlAbort(task.id);
  try {
    // 1. Understand the user's natural-language instruction
    const understandingResult = await understandTask(
      task.instruction,
      task.preferences ?? {},
      { signal: planSignal }
    );

    latestTask = await persistUpdate({
      understanding: understandingResult.structured,
      logMessage: `Task understood (${understandingResult.structured.taskType}).`,
    });

    const signalAfterUnderstand = getTaskControlSignal(task.id);
    if (signalAfterUnderstand === "stop") {
      clearTaskControlSignal(task.id);
      return persistUpdate({
        status: "stopped",
        error: null,
        logMessage: "Task stopped by user during planning.",
      });
    }
    if (signalAfterUnderstand === "pause") {
      clearTaskControlSignal(task.id);
      return persistUpdate({
        status: "paused",
        error: null,
        logMessage: "Task paused by user during planning.",
      });
    }

    // 2. Build an ordered execution plan from the structured understanding
    const planResult = await createTaskPlan(understandingResult, {
      signal: planSignal,
    });

    latestTask = await persistUpdate({
      plan: planResult.plan,
      status: "planned",
      progress: {
        phase: "planned",
        currentStepIndex: 0,
        totalSteps: planResult.plan.steps.length,
        completedSteps: 0,
        currentStepLabel:
          planResult.plan.steps[0]?.description || "Plan ready for browser execution",
        currentUrl: null,
        cycle: 0,
        maxCycles: 0,
        completedSources: 0,
        failedSources: 0,
        partialItemsCount: 0,
        updatedAt: new Date().toISOString(),
      },
      logMessage: `Execution plan created with ${planResult.plan.steps.length} steps.`,
    });

    return latestTask;
  } catch (error) {
    const ctrlSignal = getTaskControlSignal(task.id);
    if (ctrlSignal === "stop") {
      clearTaskControlSignal(task.id);
      return persistUpdate({
        status: "stopped",
        error: null,
        logMessage: "Task stopped by user during planning.",
      });
    }
    if (ctrlSignal === "pause") {
      clearTaskControlSignal(task.id);
      return persistUpdate({
        status: "paused",
        error: null,
        logMessage: "Task paused by user during planning.",
      });
    }

    await persistUpdate({
      status: "failed",
      error: error.message || "Orchestration failed.",
      logMessage: `Orchestration failed: ${error.message || "Unknown error"}`,
    });

    throw error;
  } finally {
    release();
  }
}

/**
 * Runs planning (if not already planned) and executes the task in Chromium
 * using the Observe -> Decide -> Act -> Verify loop.
 */
export async function executeTaskWithBrowser(task, persistUpdate, options = {}) {
  clearTaskControlSignal(task.id);
  let workingTask = task;

  if (!workingTask.understanding || !workingTask.plan) {
    workingTask = await orchestrateTask(workingTask, persistUpdate);
    if (workingTask.status === "stopped" || workingTask.status === "paused") {
      return workingTask;
    }
    const postPlanSignal = getTaskControlSignal(workingTask.id);
    if (postPlanSignal === "stop") {
      clearTaskControlSignal(workingTask.id);
      return persistUpdate({
        status: "stopped",
        error: null,
        logMessage: "Task stopped by user before browser launch.",
      });
    }
    if (postPlanSignal === "pause") {
      clearTaskControlSignal(workingTask.id);
      return persistUpdate({
        status: "paused",
        error: null,
        logMessage: "Task paused by user after planning.",
      });
    }
  }

  const requiresDeepWorkflow = Boolean(
    workingTask.understanding?.requiresMultipleSites ||
      workingTask.understanding?.requiresComparison ||
      workingTask.understanding?.requiresApplicationOrForm
  );

  const planStepsCount = Array.isArray(workingTask.plan?.steps)
    ? workingTask.plan.steps.length
    : 0;
  const preservedExtractedData =
    workingTask.result?.extractedData ?? null;

  await persistUpdate({
    status: "running",
    error: null,
    progress: {
      phase: "running",
      currentStepIndex: Math.max(1, (options.previousCycles?.length ?? 0) + 1),
      totalSteps: planStepsCount,
      completedSteps: Math.min(planStepsCount, options.previousCycles?.length ?? 0),
      currentStepLabel:
        workingTask.plan?.steps?.[0]?.description ||
        "Starting Chromium automation session...",
      currentUrl: null,
      cycle: options.previousCycles?.length ?? 0,
      maxCycles: requiresDeepWorkflow ? 26 : 20,
      completedSources: 0,
      failedSources: 0,
      partialItemsCount: preservedExtractedData?.items?.length ?? 0,
      updatedAt: new Date().toISOString(),
    },
    logMessage: options.approvedAction
      ? "Resuming browser execution after human approval."
      : options.resumeFromUserPause
      ? "Resuming paused task execution in existing browser session."
      : "Starting browser execution (Observe -> Decide -> Act -> Verify).",
  });

  let latestProgressiveExtracted = preservedExtractedData;

  try {
    const loopResult = await runObserveDecideActVerifyLoop(workingTask, {
      headless: options.headless ?? false,
      maxCycles: options.maxCycles ?? (requiresDeepWorkflow ? 26 : 20),
      approvedAction: options.approvedAction ?? null,
      approvedReason: options.approvedReason ?? "",
      resumeFromUserPause: Boolean(options.resumeFromUserPause),
      previousCycles: options.previousCycles ?? [],
      onCycleLog: async (message) => {
        await persistUpdate({ logMessage: message });
      },
      onProgress: async (progressPayload, partialExtractedData = undefined) => {
        const updateDoc = {
          progress: {
            ...progressPayload,
            updatedAt: new Date().toISOString(),
          },
        };
        if (partialExtractedData) {
          latestProgressiveExtracted = partialExtractedData;
          updateDoc.result = {
            status: "running",
            summary: partialExtractedData.summary || "Gathering verified results...",
            totalCycles: progressPayload.cycle ?? 0,
            recoveryAttempts: 0,
            cycles: [],
            extractedData: partialExtractedData,
          };
        }
        await persistUpdate(updateDoc);
      },
    });

    const { observations, pendingApproval, ...publicLoopResult } = loopResult;

    if (loopResult.status === "paused") {
      return persistUpdate({
        status: "paused",
        progress: {
          phase: "paused",
          currentStepIndex: loopResult.totalCycles,
          totalSteps: planStepsCount,
          completedSteps: Math.min(planStepsCount, loopResult.totalCycles),
          currentStepLabel: "Execution paused safely by user.",
          currentUrl: loopResult.cycles?.at(-1)?.resultingUrl ?? null,
          cycle: loopResult.totalCycles,
          maxCycles: requiresDeepWorkflow ? 26 : 20,
          completedSources: observations?.length ?? 0,
          failedSources: 0,
          partialItemsCount: latestProgressiveExtracted?.items?.length ?? 0,
          updatedAt: new Date().toISOString(),
        },
        result: {
          ...publicLoopResult,
          extractedData: latestProgressiveExtracted,
        },
        error: null,
        logMessage: "Task paused by user.",
      });
    }

    if (loopResult.status === "stopped") {
      return persistUpdate({
        status: "stopped",
        pendingApproval: workingTask.pendingApproval ?? null,
        progress: {
          phase: "stopped",
          currentStepIndex: loopResult.totalCycles,
          totalSteps: planStepsCount,
          completedSteps: Math.min(planStepsCount, loopResult.totalCycles),
          currentStepLabel: "Execution stopped by user.",
          currentUrl: loopResult.cycles?.at(-1)?.resultingUrl ?? null,
          cycle: loopResult.totalCycles,
          maxCycles: requiresDeepWorkflow ? 26 : 20,
          completedSources: observations?.length ?? 0,
          failedSources: 0,
          partialItemsCount: latestProgressiveExtracted?.items?.length ?? 0,
          updatedAt: new Date().toISOString(),
        },
        result: {
          ...publicLoopResult,
          extractedData: latestProgressiveExtracted,
        },
        error: null,
        logMessage: "Task stopped by user.",
      });
    }

    if (
      loopResult.status === "pending_form_approval" ||
      loopResult.status === "awaiting_approval"
    ) {
      return persistUpdate({
        status: "pending_form_approval",
        pendingApproval,
        progress: {
          phase: "awaiting_approval",
          currentStepIndex: Math.max(1, loopResult.totalCycles + 1),
          totalSteps: planStepsCount,
          completedSteps: Math.min(planStepsCount, loopResult.totalCycles),
          currentStepLabel: pendingApproval?.reason || "Waiting for human approval.",
          currentUrl: loopResult.cycles?.at(-1)?.resultingUrl ?? null,
          cycle: loopResult.totalCycles,
          maxCycles: requiresDeepWorkflow ? 26 : 20,
          completedSources: observations?.length ?? 0,
          failedSources: 0,
          partialItemsCount: latestProgressiveExtracted?.items?.length ?? 0,
          updatedAt: new Date().toISOString(),
        },
        result: {
          ...publicLoopResult,
          extractedData: latestProgressiveExtracted,
        },
        error: null,
        logMessage: `Pending form/checkout approval: ${pendingApproval.reason}`,
      });
    }

    let extractedData = latestProgressiveExtracted;

    if (loopResult.status === "completed") {
      await persistUpdate({
        progress: {
          phase: "extracting",
          currentStepIndex: planStepsCount || loopResult.totalCycles,
          totalSteps: planStepsCount || loopResult.totalCycles,
          completedSteps: Math.max(0, (planStepsCount || loopResult.totalCycles) - 1),
          currentStepLabel: "Finalizing & verifying structured comparison results...",
          currentUrl: loopResult.cycles?.at(-1)?.resultingUrl ?? null,
          cycle: loopResult.totalCycles,
          maxCycles: requiresDeepWorkflow ? 26 : 20,
          completedSources: observations?.length ?? 0,
          failedSources: 0,
          partialItemsCount: latestProgressiveExtracted?.items?.length ?? 0,
          updatedAt: new Date().toISOString(),
        },
      });
      const { signal: extractSignal, release: releaseExtract } =
        acquireTaskControlAbort(workingTask.id);
      try {
        const extraction = await extractStructuredData({
          instruction: workingTask.instruction,
          preferences: workingTask.preferences ?? {},
          understanding: workingTask.understanding ?? null,
          observations,
          rawSummary: loopResult.summary,
          cycles: loopResult.cycles ?? [],
          pendingApproval: workingTask.pendingApproval ?? null,
          signal: extractSignal,
        });
        extractedData = extraction.extractedData;

        await persistUpdate({
          logMessage: `Extracted and validated ${extractedData.totalFound} structured item(s).`,
        });
      } catch (extractError) {
        if (getTaskControlSignal(workingTask.id) === "stop") {
          clearTaskControlSignal(workingTask.id);
          return persistUpdate({
            status: "stopped",
            result: {
              ...publicLoopResult,
              extractedData: latestProgressiveExtracted,
            },
            error: null,
            logMessage: "Task stopped by user.",
          });
        }
        await persistUpdate({
          logMessage: `Data extraction skipped: ${extractError.message}`,
        });
      } finally {
        releaseExtract();
      }
    }

    const finalTask = await persistUpdate({
      status: loopResult.status,
      pendingApproval: options.approvedAction ? workingTask.pendingApproval : null,
      progress: {
        phase: loopResult.status,
        currentStepIndex: planStepsCount || loopResult.totalCycles,
        totalSteps: planStepsCount || loopResult.totalCycles,
        completedSteps:
          loopResult.status === "completed"
            ? planStepsCount || loopResult.totalCycles
            : Math.min(planStepsCount || loopResult.totalCycles, loopResult.totalCycles),
        currentStepLabel:
          loopResult.status === "completed"
            ? "Execution and verification completed."
            : loopResult.summary || "Execution ended.",
        currentUrl: loopResult.cycles?.at(-1)?.resultingUrl ?? null,
        cycle: loopResult.totalCycles,
        maxCycles: requiresDeepWorkflow ? 26 : 20,
        completedSources: observations?.length ?? 0,
        failedSources: 0,
        partialItemsCount: extractedData?.items?.length ?? 0,
        updatedAt: new Date().toISOString(),
      },
      result: {
        ...publicLoopResult,
        extractedData,
      },
      error: loopResult.status === "failed" ? loopResult.summary : null,
      logMessage: `Browser execution finished with status: ${loopResult.status}.`,
    });

    return finalTask;
  } catch (error) {
    if (getTaskControlSignal(workingTask.id) === "stop") {
      clearTaskControlSignal(workingTask.id);
      return persistUpdate({
        status: "stopped",
        error: null,
        logMessage: "Task stopped by user.",
      });
    }
    await persistUpdate({
      status: "failed",
      error: error.message || "Browser execution failed.",
      logMessage: `Browser execution failed: ${error.message || "Unknown error"}`,
    });
    throw error;
  }
}

const activeApprovalResolutions = new Set();

/**
 * Resolves a pending human approval request:
 * - If rejected: marks task as failed and logs rejection.
 * - If approved: marks approval as approved and resumes browser execution.
 */
export async function resolveTaskApproval(
  task,
  {
    approved,
    comment = "",
    selectedOption = null,
    providedFields = null,
    uploadedDocuments = null,
  },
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

  if (activeApprovalResolutions.has(task.id)) {
    const error = new Error(
      "Approval resolution is already in progress for this task."
    );
    error.status = 409;
    throw error;
  }

  activeApprovalResolutions.add(task.id);

  try {
    const resolvedApproval = {
      ...task.pendingApproval,
      decision: approved ? "approved" : "rejected",
      comment: comment.trim() || null,
      ...(selectedOption ? { selectedOption } : {}),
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

    const updatedPreferences = { ...(task.preferences ?? {}) };
    const cleanProvidedFields = {};
    if (providedFields && typeof providedFields === "object") {
      for (const [key, value] of Object.entries(providedFields)) {
        if (typeof value === "string" && value.trim().length > 0) {
          cleanProvidedFields[key] = value.trim();
        }
      }
    }

    if (selectedOption && typeof selectedOption === "object") {
      updatedPreferences.selectedOption = selectedOption;
    }
    if (Object.keys(cleanProvidedFields).length > 0) {
      updatedPreferences.userProfile = {
        ...(typeof updatedPreferences.userProfile === "object" &&
        updatedPreferences.userProfile !== null
          ? updatedPreferences.userProfile
          : {}),
        ...cleanProvidedFields,
      };
    }
    if (
      uploadedDocuments &&
      typeof uploadedDocuments === "object" &&
      Object.keys(uploadedDocuments).length > 0
    ) {
      updatedPreferences.uploadedDocuments = {
        ...(typeof updatedPreferences.uploadedDocuments === "object" &&
        updatedPreferences.uploadedDocuments !== null
          ? updatedPreferences.uploadedDocuments
          : {}),
        ...uploadedDocuments,
      };
    }

    const summaryExtras = [];
    if (selectedOption?.title) {
      summaryExtras.push(`Selected: "${selectedOption.title}"`);
    }
    if (Object.keys(cleanProvidedFields).length > 0) {
      summaryExtras.push(
        `Fields provided: ${Object.keys(cleanProvidedFields).join(", ")}`
      );
    }

    const updatedTask = await persistUpdate({
      preferences: updatedPreferences,
      pendingApproval: resolvedApproval,
      logMessage: `Human approval granted for ${resolvedApproval.action.tool}${
        summaryExtras.length ? ` (${summaryExtras.join("; ")})` : ""
      }. Resuming execution.`,
    });

    const effectiveAction =
      resolvedApproval.action?.tool === "user_input_resolved"
        ? {
            tool: "user_input_resolved",
            args: {
              approvalKind:
                resolvedApproval.approvalKind ||
                resolvedApproval.action?.args?.approvalKind ||
                "confirm_action",
              selectedOption: selectedOption ?? null,
              providedFields:
                Object.keys(cleanProvidedFields).length > 0
                  ? cleanProvidedFields
                  : null,
            },
          }
        : resolvedApproval.action;

    return await executeTaskWithBrowser(
      { ...updatedTask, preferences: updatedPreferences },
      persistUpdate,
      {
        headless: options.headless ?? false,
        approvedAction: effectiveAction,
        approvedReason: resolvedApproval.reason ?? "",
        previousCycles: task.result?.cycles ?? [],
      }
    );
  } finally {
    activeApprovalResolutions.delete(task.id);
  }
}

const activeTaskResumes = new Set();

/**
 * Resumes a user-paused task from the exact step in its preserved browser session.
 */
export async function resumePausedTask(task, persistUpdate, options = {}) {
  if (task.status !== "paused") {
    const error = new Error(
      task.status === "pending_form_approval" || task.status === "awaiting_approval"
        ? "Task is awaiting HITL approval. Please use Approve & Submit or Reject."
        : `Task cannot be resumed from status "${task.status}".`
    );
    error.status = 400;
    throw error;
  }

  if (activeTaskResumes.has(task.id)) {
    const error = new Error("Task resume is already in progress.");
    error.status = 409;
    throw error;
  }

  activeTaskResumes.add(task.id);
  try {
    const hasSession = hasPausedUserSession(task.id);
    const hasCycles =
      Array.isArray(task.result?.cycles) && task.result.cycles.length > 0;

    if (!hasSession && hasCycles) {
      const err = new Error(
        "Paused browser session is no longer active (server restarted or browser closed). Please start a new run."
      );
      err.status = 409;
      throw err;
    }

    return await executeTaskWithBrowser(task, persistUpdate, {
      headless: options.headless ?? false,
      resumeFromUserPause: hasSession,
      previousCycles: task.result?.cycles ?? [],
    });
  } finally {
    activeTaskResumes.delete(task.id);
  }
}