import crypto from "node:crypto";
import Task, { toTaskSummaryJson } from "../models/Task.js";
import { isDatabaseConnected } from "../config/db.js";
import { understandTask } from "../services/taskUnderstandingService.js";
import { createTaskPlan } from "../services/taskPlannerService.js";
import {
  executeTaskWithBrowser,
  orchestrateTask,
  resolveTaskApproval,
  resumePausedTask,
} from "../services/agentOrchestrator.js";
import {
  closePausedBrowserSession,
  requestTaskPause,
  requestTaskStop,
} from "../services/agentLoopService.js";
import { runWithTools } from "../services/geminiService.js";
import {
  executeLiveTool,
  liveToolDeclarations,
} from "../tools/liveTools.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpClientService } from "../services/mcpClientService.js";
import { createPlaywrightMcpClient } from "../services/playwrightMcpService.js";
import { runBrowserAutomation } from "../services/browserAutomationService.js";
import { extractStructuredData } from "../services/dataExtractorService.js";
import {
  finalizePreviewSession,
  getPreviewSnapshot,
  issuePreviewToken,
  validatePreviewToken,
} from "../services/browserPreviewService.js";
import { interpretVoiceInput } from "../services/voiceService.js";
import { getRawUserProfile } from "../services/authService.js";
import { findUserDocumentPath } from "../services/documentService.js";

// In-memory store used when MongoDB is not configured or connected.
const inMemoryTasks = [];
const activeExecutionPromises = new Map();
const activeControlOps = new Set();

async function fetchTaskRecord(id, userId = null) {
  if (isDatabaseConnected()) {
    const filter = userId ? { taskId: id, userId } : { taskId: id };
    const doc = await Task.findOne(filter).exec();
    return doc ? doc.toJSON() : null;
  }
  return (
    inMemoryTasks.find(
      (item) => item.id === id && (!userId || item.userId === userId)
    ) ?? null
  );
}

function trackExecutionPromise(id, promise) {
  activeExecutionPromises.set(id, promise);
  return promise.finally(() => {
    if (activeExecutionPromises.get(id) === promise) {
      activeExecutionPromises.delete(id);
    }
  });
}

function normalizePreferences(preferences) {
  if (preferences === undefined) {
    return {};
  }

  if (
    typeof preferences !== "object" ||
    preferences === null ||
    Array.isArray(preferences)
  ) {
    return null;
  }

  return preferences;
}

/**
 * POST /api/tasks
 * Validates natural-language task instructions and registers a pending task.
 * Future phases will dispatch created tasks to the AI Task Planner & Agent Orchestrator.
 */
export async function createTask(req, res, next) {
  try {
    const { instruction, preferences } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const normalizedPreferences = normalizePreferences(preferences);
    if (normalizedPreferences === null) {
      return res.status(400).json({
        success: false,
        message: "Preferences must be a valid JSON object.",
      });
    }

    const rawSavedProfile = await getRawUserProfile(req.user.id);
    const savedProfileFields = {};
    for (const k of [
      "fullName",
      "email",
      "phone",
      "address",
      "location",
      "age",
      "professionalLink",
      "portfolioOrResumeUrl",
      "experienceSummary",
    ]) {
      const val = rawSavedProfile?.[k];
      if (typeof val === "string" && val.trim().length > 0) {
        savedProfileFields[k] = val.trim();
      }
    }

    const requestProfile =
      normalizedPreferences.userProfile &&
      typeof normalizedPreferences.userProfile === "object" &&
      !Array.isArray(normalizedPreferences.userProfile)
        ? normalizedPreferences.userProfile
        : {};

    const mergedUserProfile = {
      ...savedProfileFields,
      ...requestProfile,
    };

    const resolvedDocs = {};
    if (rawSavedProfile?.resumeDocument?.docId && rawSavedProfile?.resumeDocument?.filePath) {
      resolvedDocs.resume = {
        docId: rawSavedProfile.resumeDocument.docId,
        originalName: rawSavedProfile.resumeDocument.originalName,
        filePath: rawSavedProfile.resumeDocument.filePath,
        uploadedAt: rawSavedProfile.resumeDocument.uploadedAt,
      };
    }

    if (
      normalizedPreferences.uploadedDocuments &&
      typeof normalizedPreferences.uploadedDocuments === "object"
    ) {
      for (const [docKey, docRef] of Object.entries(
        normalizedPreferences.uploadedDocuments
      )) {
        const docId =
          typeof docRef === "string" ? docRef : docRef?.docId;
        if (docId) {
          const verifiedDoc = await findUserDocumentPath(req.user.id, docId);
          if (verifiedDoc) {
            resolvedDocs[docKey] = verifiedDoc;
          }
        }
      }
    }

    const finalPreferences = {
      ...normalizedPreferences,
      ...(Object.keys(mergedUserProfile).length > 0
        ? { userProfile: mergedUserProfile }
        : {}),
      ...(Object.keys(resolvedDocs).length > 0
        ? { uploadedDocuments: resolvedDocs }
        : {}),
    };

    const taskId = `task_${crypto.randomUUID()}`;
    const trimmedInstruction = instruction.trim();

    if (isDatabaseConnected()) {
      const created = await Task.create({
        taskId,
        userId: req.user.id,
        instruction: trimmedInstruction,
        status: "pending",
        preferences: finalPreferences,
      });

      return res.status(201).json({
        success: true,
        message: "Task queued successfully.",
        task: created.toJSON(),
      });
    }

    const task = {
      id: taskId,
      userId: req.user.id,
      instruction: trimmedInstruction,
      status: "pending",
      preferences: finalPreferences,
      createdAt: new Date().toISOString(),
    };

    inMemoryTasks.unshift(task);

    return res.status(201).json({
      success: true,
      message: "Task queued successfully.",
      task,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/tasks
 * Returns recorded tasks ordered from newest to oldest.
 * Supports optional ?view=summary, ?status=, ?q=, ?limit=, ?offset= without breaking full default output.
 */
export async function getTasks(req, res, next) {
  try {
    const view = typeof req.query?.view === "string" ? req.query.view : "";
    const statusFilter =
      typeof req.query?.status === "string" ? req.query.status.trim() : "";
    const queryFilter =
      typeof req.query?.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const limitNum = Number(req.query?.limit);
    const offsetNum = Number(req.query?.offset);

    let tasksList = [];
    let totalCount = 0;

    if (isDatabaseConnected()) {
      const mongoFilter = { userId: req.user.id };
      if (statusFilter && statusFilter !== "all") {
        if (statusFilter === "active") {
          mongoFilter.status = {
            $in: [
              "pending",
              "planning",
              "planned",
              "running",
              "paused",
              "pending_form_approval",
              "awaiting_approval",
            ],
          };
        } else {
          mongoFilter.status = statusFilter;
        }
      }
      if (queryFilter) {
        mongoFilter.instruction = {
          $regex: queryFilter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        };
      }

      if (view === "summary") {
        // Projection excludes heavy cycles array & keeps query snappy
        const query = Task.find(mongoFilter)
          .sort({ createdAt: -1 })
          .select("-result.cycles");
        if (Number.isFinite(offsetNum) && offsetNum > 0) {
          query.skip(Math.floor(offsetNum));
        }
        if (Number.isFinite(limitNum) && limitNum > 0) {
          query.limit(Math.min(200, Math.floor(limitNum)));
        }
        const [docs, countVal] = await Promise.all([
          query.lean().exec(),
          Task.countDocuments(mongoFilter),
        ]);
        tasksList = docs.map((doc) => toTaskSummaryJson(doc));
        totalCount = countVal;
      } else {
        const docs = await Task.find(mongoFilter).sort({ createdAt: -1 }).exec();
        tasksList = docs.map((doc) => doc.toJSON());
        totalCount = tasksList.length;
      }
    } else {
      let filtered = inMemoryTasks.filter((t) => t.userId === req.user.id);
      if (statusFilter && statusFilter !== "all") {
        filtered =
          statusFilter === "active"
            ? filtered.filter((t) =>
                [
                  "pending",
                  "planning",
                  "planned",
                  "running",
                  "paused",
                  "pending_form_approval",
                  "awaiting_approval",
                ].includes(t.status)
              )
            : filtered.filter((t) => t.status === statusFilter);
      }
      if (queryFilter) {
        filtered = filtered.filter((t) =>
          String(t.instruction || "").toLowerCase().includes(queryFilter)
        );
      }
      totalCount = filtered.length;
      const start =
        Number.isFinite(offsetNum) && offsetNum > 0 ? Math.floor(offsetNum) : 0;
      const end =
        Number.isFinite(limitNum) && limitNum > 0
          ? start + Math.min(200, Math.floor(limitNum))
          : undefined;
      const sliced = filtered.slice(start, end);
      tasksList =
        view === "summary" ? sliced.map((t) => toTaskSummaryJson(t)) : sliced;
    }

    return res.status(200).json({
      success: true,
      count: totalCount,
      tasks: tasksList,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/understand
 * Analyzes a natural-language instruction using Gemini without creating/running a task yet.
 */
export async function analyzeTaskInstruction(req, res, next) {
  try {
    const { instruction, preferences } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const normalizedPreferences = normalizePreferences(preferences);
    if (normalizedPreferences === null) {
      return res.status(400).json({
        success: false,
        message: "Preferences must be a valid JSON object.",
      });
    }

    const understanding = await understandTask(
      instruction,
      normalizedPreferences
    );

    return res.status(200).json({
      success: true,
      understanding,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/plan
 * Runs Task Understanding followed by AI Task Planning for a natural-language instruction.
 */
export async function planTaskInstruction(req, res, next) {
  try {
    const { instruction, preferences } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const normalizedPreferences = normalizePreferences(preferences);
    if (normalizedPreferences === null) {
      return res.status(400).json({
        success: false,
        message: "Preferences must be a valid JSON object.",
      });
    }

    const understanding = await understandTask(
      instruction,
      normalizedPreferences
    );
    const planning = await createTaskPlan(understanding);

    return res.status(200).json({
      success: true,
      understanding: understanding.structured,
      plan: planning.plan,
      model: planning.model,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/tasks/:id
 * Returns a single task with its understanding, plan, and execution logs.
 */
export async function getTaskById(req, res, next) {
  try {
    const { id } = req.params;

    if (isDatabaseConnected()) {
      const doc = await Task.findOne({ taskId: id, userId: req.user.id }).exec();
      if (!doc) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      return res.status(200).json({
        success: true,
        task: doc.toJSON(),
      });
    }

    const task = inMemoryTasks.find(
      (item) => item.id === id && item.userId === req.user.id
    );
    if (!task) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    return res.status(200).json({
      success: true,
      task,
    });
  } catch (error) {
    return next(error);
  }
}

async function runWithTaskPersistence(id, runner, userId = null) {
  if (isDatabaseConnected()) {
    const filter = userId ? { taskId: id, userId } : { taskId: id };
    const doc = await Task.findOne(filter).exec();
    if (!doc) {
      return null;
    }

    let saveQueue = Promise.resolve();
    const persistUpdate = async ({
      status,
      preferences,
      understanding,
      plan,
      progress,
      result,
      pendingApproval,
      error,
      logMessage,
    }) => {
      const runSave = async () => {
        if (status !== undefined) doc.status = status;
        if (preferences !== undefined) {
          doc.preferences = preferences;
          doc.markModified("preferences");
        }
        if (understanding !== undefined) doc.understanding = understanding;
        if (plan !== undefined) doc.plan = plan;
        if (progress !== undefined) {
          doc.progress = progress;
          doc.markModified("progress");
        }
        if (result !== undefined) {
          doc.result = result;
          doc.markModified("result");
        }
        if (pendingApproval !== undefined) {
          doc.pendingApproval = pendingApproval;
          doc.markModified("pendingApproval");
        }
        if (error !== undefined) doc.error = error;
        if (logMessage) {
          doc.logs.push({ message: logMessage, timestamp: new Date() });
        }
        await doc.save();
        return doc.toJSON();
      };

      const queued = saveQueue.then(runSave, runSave);
      saveQueue = queued.catch(() => {});
      return queued;
    };

    return runner(
      { ...doc.toJSON(), preferences: doc.preferences ?? {} },
      persistUpdate
    );
  }

  const task = inMemoryTasks.find(
    (item) => item.id === id && (!userId || item.userId === userId)
  );
  if (!task) {
    return null;
  }

  task.logs = task.logs ?? [];

  const persistUpdate = async ({
    status,
    preferences,
    understanding,
    plan,
    progress,
    result,
    pendingApproval,
    error,
    logMessage,
  }) => {
    if (status !== undefined) task.status = status;
    if (preferences !== undefined) task.preferences = preferences;
    if (understanding !== undefined) task.understanding = understanding;
    if (plan !== undefined) task.plan = plan;
    if (progress !== undefined) task.progress = progress;
    if (result !== undefined) task.result = result;
    if (pendingApproval !== undefined) task.pendingApproval = pendingApproval;
    if (error !== undefined) task.error = error;
    if (logMessage) {
      task.logs.push({
        message: logMessage,
        timestamp: new Date().toISOString(),
      });
    }
    task.updatedAt = new Date().toISOString();
    return { ...task };
  };

  return runner(task, persistUpdate);
}

/**
 * POST /api/tasks/:id/orchestrate
 * Runs the Agent Orchestrator on an existing task and persists understanding, plan, and logs.
 */
export async function orchestrateTaskById(req, res, next) {
  try {
    const updatedTask = await runWithTaskPersistence(
      req.params.id,
      (task, persistUpdate) => orchestrateTask(task, persistUpdate),
      req.user.id
    );

    if (!updatedTask) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Task orchestrated successfully.",
      task: updatedTask,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/:id/execute
 * Executes a task end-to-end (Plan + Observe-Decide-Act-Verify browser loop) and saves results.
 */
export async function executeTaskById(req, res, next) {
  try {
    const { id } = req.params;
    const { headless = false, async: runAsync = false } = req.body ?? {};

    if (activeExecutionPromises.has(id)) {
      return res.status(409).json({
        success: false,
        message: "Task execution is already in progress.",
      });
    }

    const existing = await fetchTaskRecord(id, req.user.id);
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }
    if (existing.status === "paused") {
      return res.status(409).json({
        success: false,
        message: "Task is paused. Use Resume to continue from the paused step.",
      });
    }
    if (
      existing.status === "pending_form_approval" ||
      existing.status === "awaiting_approval"
    ) {
      return res.status(409).json({
        success: false,
        message: "Task is awaiting human approval.",
      });
    }

    const execPromise = runWithTaskPersistence(
      id,
      (task, persistUpdate) =>
        executeTaskWithBrowser(task, persistUpdate, {
          headless: Boolean(headless),
        }),
      req.user.id
    );
    const trackedPromise = trackExecutionPromise(id, execPromise);

    if (runAsync) {
      trackedPromise.catch((err) => {
        console.error(`[Async Execute Error] ${id}:`, err?.message || err);
      });
      const initialTask = {
        ...existing,
        status: existing.understanding && existing.plan ? "running" : "planning",
        error: null,
      };
      return res.status(202).json({
        success: true,
        async: true,
        message: "Task execution started.",
        task: initialTask,
      });
    }

    const executedTask = await trackedPromise;

    if (!executedTask) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Task execution finished.",
      task: executedTask,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/test-tools
 * Runs Gemini Function Calling with live web and MongoDB tools.
 */
export async function testToolCalling(req, res, next) {
  try {
    const { instruction } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const result = await runWithTools(instruction, {
      systemInstruction:
        "You are WebPilot AI. Use the provided live tools when external information, webpage contents, or saved MongoDB tasks are needed. Only report facts observed from tool outputs.",
      functionDeclarations: liveToolDeclarations,
      executeTool: executeLiveTool,
      maxIterations: 5,
    });

    return res.status(200).json({
      success: true,
      result,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/test-mcp
 * Connects the MCP Client to our stdio MCP server, discovers tools dynamically,
 * and lets Gemini execute them through MCP.
 */
export async function testMcpClient(req, res, next) {
  const mcpClient = new McpClientService();

  try {
    const { instruction } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const mcpServerPath = path.resolve(
      currentDir,
      "../mcp/liveWebMcpServer.js"
    );

    await mcpClient.connect("node", [mcpServerPath]);

    const discoveredTools = await mcpClient.getGeminiFunctionDeclarations();

    const result = await runWithTools(instruction, {
      systemInstruction:
        "You are WebPilot AI connected to an MCP server. Use the discovered MCP tools to answer accurately using only observed outputs.",
      functionDeclarations: discoveredTools,
      executeTool: (name, args) => mcpClient.callTool(name, args),
      maxIterations: 5,
    });

    return res.status(200).json({
      success: true,
      discoveredTools: discoveredTools.map((tool) => tool.name),
      result,
    });
  } catch (error) {
    return next(error);
  } finally {
    await mcpClient.disconnect();
  }
}

/**
 * GET /api/tasks/playwright-tools
 * Connects to the Playwright MCP Server and lists all available browser tools.
 */
export async function getPlaywrightTools(_req, res, next) {
  let mcpClient = null;

  try {
    mcpClient = await createPlaywrightMcpClient({ headless: true });
    const tools = await mcpClient.listTools();

    return res.status(200).json({
      success: true,
      count: tools.length,
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? "",
      })),
    });
  } catch (error) {
    return next(error);
  } finally {
    if (mcpClient) {
      await mcpClient.disconnect();
    }
  }
}

/**
 * POST /api/tasks/test-playwright
 * Launches Chromium via Playwright MCP, navigates to a URL, and returns a page snapshot.
 */
export async function testPlaywrightConnection(req, res, next) {
  let mcpClient = null;

  try {
    const { url = "https://react.dev", headless = false } = req.body ?? {};

    if (typeof url !== "string" || !url.startsWith("http")) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid http:// or https:// URL.",
      });
    }

    mcpClient = await createPlaywrightMcpClient({ headless: Boolean(headless) });

    const navigateResult = await mcpClient.callTool("browser_navigate", {
      url,
    });
    const snapshotResult = await mcpClient.callTool("browser_snapshot", {});

    return res.status(200).json({
      success: true,
      url,
      navigateResult,
      snapshotPreview:
        typeof snapshotResult.output === "string"
          ? snapshotResult.output.slice(0, 1500)
          : snapshotResult,
    });
  } catch (error) {
    return next(error);
  } finally {
    if (mcpClient) {
      await mcpClient.disconnect();
    }
  }
}

/**
 * POST /api/tasks/automate
 * Runs Gemini + Playwright MCP autonomous browser automation for an instruction.
 */
export async function automateBrowserTask(req, res, next) {
  try {
    const { instruction, headless = false } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const automationResult = await runBrowserAutomation(instruction, {
      headless: Boolean(headless),
      maxIterations: 8,
    });

    return res.status(200).json({
      success: true,
      automation: automationResult,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/extract
 * Extracts and Zod-validates structured items from a live webpage URL or provided text content.
 */
export async function extractTaskData(req, res, next) {
  try {
    const { instruction, url, content, preferences } = req.body ?? {};

    if (typeof instruction !== "string" || instruction.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: "Instruction must be a non-empty string.",
      });
    }

    const normalizedPreferences = normalizePreferences(preferences);
    if (normalizedPreferences === null) {
      return res.status(400).json({
        success: false,
        message: "Preferences must be a valid JSON object.",
      });
    }

    let observations = [];

    if (typeof url === "string" && url.trim().length > 0) {
      const pageData = await executeLiveTool("fetch_webpage", {
        url: url.trim(),
      });
      observations = [
        {
          pageUrl: pageData.url ?? url.trim(),
          pageTitle: pageData.title ?? "",
          snapshotText: pageData.textPreview ?? JSON.stringify(pageData),
        },
      ];
    } else if (typeof content === "string" && content.trim().length > 0) {
      observations = [
        {
          pageUrl: "provided-content",
          pageTitle: "Provided Content",
          snapshotText: content.trim(),
        },
      ];
    } else {
      return res.status(400).json({
        success: false,
        message: "Provide either a valid url or content to extract data from.",
      });
    }

    const extraction = await extractStructuredData({
      instruction: instruction.trim(),
      preferences: normalizedPreferences,
      observations,
    });

    return res.status(200).json({
      success: true,
      model: extraction.model,
      extractedData: extraction.extractedData,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/:id/approval
 * Approves or rejects a sensitive action when a task is in "awaiting_approval" status.
 */
export async function resolveTaskApprovalById(req, res, next) {
  try {
    const {
      approved,
      comment = "",
      headless = false,
      async: runAsync = false,
      selectedOption = null,
      providedFields = null,
      uploadedDocuments = null,
    } = req.body ?? {};

    if (typeof approved !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Field 'approved' must be a boolean (true or false).",
      });
    }

    const cleanSelectedOption =
      selectedOption && typeof selectedOption === "object" && !Array.isArray(selectedOption)
        ? selectedOption
        : null;
    const cleanProvidedFields =
      providedFields && typeof providedFields === "object" && !Array.isArray(providedFields)
        ? providedFields
        : null;

    const resolvedUploadedDocs = {};
    if (
      uploadedDocuments &&
      typeof uploadedDocuments === "object" &&
      !Array.isArray(uploadedDocuments)
    ) {
      for (const [docKey, docRef] of Object.entries(uploadedDocuments)) {
        const docId =
          typeof docRef === "string" ? docRef : docRef?.docId;
        if (docId) {
          const verifiedDoc = await findUserDocumentPath(req.user.id, docId);
          if (verifiedDoc) {
            resolvedUploadedDocs[docKey] = verifiedDoc;
          }
        }
      }
    }
    const cleanUploadedDocuments =
      Object.keys(resolvedUploadedDocs).length > 0 ? resolvedUploadedDocs : null;

    const { id } = req.params;

    if (approved && runAsync) {
      if (activeExecutionPromises.has(id)) {
        return res.status(409).json({
          success: false,
          message: "Task execution is already in progress.",
        });
      }
      const existing = await fetchTaskRecord(id, req.user.id);
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }
      if (
        (existing.status !== "pending_form_approval" &&
          existing.status !== "awaiting_approval") ||
        !existing.pendingApproval
      ) {
        return res.status(400).json({
          success: false,
          message: "Task is not currently in pending form approval status.",
        });
      }

      const execPromise = runWithTaskPersistence(
        id,
        (task, persistUpdate) =>
          resolveTaskApproval(
            task,
            {
              approved: true,
              comment: typeof comment === "string" ? comment : "",
              selectedOption: cleanSelectedOption,
              providedFields: cleanProvidedFields,
              uploadedDocuments: cleanUploadedDocuments,
            },
            persistUpdate,
            { headless: Boolean(headless) }
          ),
        req.user.id
      );
      trackExecutionPromise(id, execPromise).catch((err) => {
        console.error(`[Async Approval Error] ${id}:`, err?.message || err);
      });

      return res.status(202).json({
        success: true,
        async: true,
        message: "Approval granted and execution resumed.",
        task: {
          ...existing,
          status: "running",
          error: null,
        },
      });
    }

    const execPromise = runWithTaskPersistence(
      id,
      (task, persistUpdate) =>
        resolveTaskApproval(
          task,
          {
            approved,
            comment: typeof comment === "string" ? comment : "",
            selectedOption: cleanSelectedOption,
            providedFields: cleanProvidedFields,
            uploadedDocuments: cleanUploadedDocuments,
          },
          persistUpdate,
          { headless: Boolean(headless) }
        ),
      req.user.id
    );
    const updatedTask = approved
      ? await trackExecutionPromise(id, execPromise)
      : await execPromise;

    if (!updatedTask) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: approved
        ? "Approval granted and execution resumed."
        : "Sensitive action rejected.",
      task: updatedTask,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/tasks/pending-approvals
 * Returns tasks saved in "pending_form_approval" status for reminders and review.
 */
export async function getPendingApprovals(req, res, next) {
  try {
    const statuses = ["pending_form_approval", "awaiting_approval"];

    if (isDatabaseConnected()) {
      const docs = await Task.find({
        userId: req.user.id,
        status: { $in: statuses },
      })
        .sort({ updatedAt: -1 })
        .exec();
      const tasks = docs.map((doc) => doc.toJSON());

      return res.status(200).json({
        success: true,
        count: tasks.length,
        tasks,
      });
    }

    const tasks = inMemoryTasks.filter(
      (item) => item.userId === req.user.id && statuses.includes(item.status)
    );
    return res.status(200).json({
      success: true,
      count: tasks.length,
      tasks,
    });
  } catch (error) {
    return next(error);
  }
}

async function doesTaskExist(id, userId = null) {
  if (isDatabaseConnected()) {
    const filter = userId ? { taskId: id, userId } : { taskId: id };
    const exists = await Task.exists(filter);
    return Boolean(exists);
  }
  return inMemoryTasks.some(
    (item) => item.id === id && (!userId || item.userId === userId)
  );
}

/**
 * POST /api/tasks/:id/preview-token
 * Issues a task-scoped read-only stream token for connecting to /ws/preview.
 */
export async function issueTaskPreviewToken(req, res, next) {
  try {
    const allowedOrigin = process.env.FRONTEND_URL || "http://localhost:3000";
    const origin = req.headers.origin;
    if (origin && origin !== allowedOrigin) {
      return res.status(403).json({
        success: false,
        message: "Origin not authorized for live preview.",
      });
    }

    const { id } = req.params;
    if (!(await doesTaskExist(id, req.user.id))) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    const issued = issuePreviewToken(id);
    return res.status(200).json({
      success: true,
      ...issued,
      wsPath: "/ws/preview",
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/tasks/:id/preview-snapshot
 * Returns the latest cached visual frame and state for an authorized preview token.
 */
export async function getTaskPreviewSnapshot(req, res, next) {
  try {
    const { id } = req.params;
    const headerToken = req.headers["x-preview-token"];
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";
    const token =
      typeof headerToken === "string" && headerToken.trim()
        ? headerToken.trim()
        : bearerToken;

    if (!validatePreviewToken(id, token)) {
      return res.status(401).json({
        success: false,
        message: "Invalid or missing preview token.",
      });
    }

    const snapshot = getPreviewSnapshot(id);
    if (!snapshot) {
      return res.status(404).json({
        success: false,
        message: "Preview session not found.",
      });
    }

    return res.status(200).json({
      success: true,
      ...snapshot,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/voice/interpret
 * Converts Marathi/Hindi/English/code-mixed voice transcript or audio
 * into editable original transcription + English internal task meaning.
 */
export async function interpretVoiceTask(req, res, next) {
  try {
    const {
      transcript = "",
      audioBase64 = "",
      mimeType = "audio/webm",
      languageHint = "auto",
    } = req.body ?? {};

    const interpretation = await interpretVoiceInput({
      transcript: typeof transcript === "string" ? transcript : "",
      audioBase64: typeof audioBase64 === "string" ? audioBase64 : "",
      mimeType: typeof mimeType === "string" ? mimeType : "audio/webm",
      languageHint: typeof languageHint === "string" ? languageHint : "auto",
    });

    return res.status(200).json({
      success: true,
      interpretation,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/:id/pause
 * Safely signals a running task to pause at the next checkpoint while preserving its browser session.
 */
export async function pauseTaskById(req, res, next) {
  const { id } = req.params;
  if (activeControlOps.has(id)) {
    return res.status(409).json({
      success: false,
      message: "Another execution control request is already in progress for this task.",
    });
  }

  activeControlOps.add(id);
  try {
    const existing = await fetchTaskRecord(id, req.user.id);
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    if (existing.status === "paused") {
      return res.status(409).json({
        success: false,
        message: "Task is already paused.",
      });
    }

    if (
      existing.status === "pending_form_approval" ||
      existing.status === "awaiting_approval"
    ) {
      return res.status(409).json({
        success: false,
        message:
          "Task is currently paused for HITL approval. Approve or reject it instead.",
      });
    }

    if (existing.status !== "running" && existing.status !== "planning") {
      return res.status(400).json({
        success: false,
        message: `Only running or planning tasks can be paused (current status: ${existing.status}).`,
      });
    }

    const activePromise = activeExecutionPromises.get(id);
    if (!activePromise) {
      return res.status(409).json({
        success: false,
        message: "No live execution loop is active for this task. Use Stop to reset it.",
      });
    }

    requestTaskPause(id);

    await Promise.race([
      activePromise.catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);

    const latest = await fetchTaskRecord(id, req.user.id);
    const isNowPaused = latest?.status === "paused";
    return res.status(isNowPaused ? 200 : 202).json({
      success: true,
      pending: !isNowPaused,
      message: isNowPaused
        ? "Task paused safely."
        : "Pause requested. Waiting for current browser step to finish.",
      task: latest,
    });
  } catch (error) {
    return next(error);
  } finally {
    activeControlOps.delete(id);
  }
}

/**
 * POST /api/tasks/:id/resume
 * Resumes a user-paused task from the exact step in its preserved browser session.
 */
export async function resumeTaskById(req, res, next) {
  const { id } = req.params;
  if (activeControlOps.has(id) || activeExecutionPromises.has(id)) {
    return res.status(409).json({
      success: false,
      message: "Task execution or control change is already in progress.",
    });
  }

  activeControlOps.add(id);
  let trackedPromise = null;
  let existingRecord = null;
  let runAsyncMode = false;
  try {
    const { headless = false, async: runAsync = false } = req.body ?? {};
    runAsyncMode = Boolean(runAsync);
    const existing = await fetchTaskRecord(id, req.user.id);
    existingRecord = existing;
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    if (existing.status !== "paused") {
      return res.status(409).json({
        success: false,
        message:
          existing.status === "pending_form_approval" ||
          existing.status === "awaiting_approval"
            ? "Task is awaiting HITL approval. Use Approve & Submit to resume."
            : `Task cannot be resumed from status "${existing.status}".`,
      });
    }

    const resumePromise = runWithTaskPersistence(
      id,
      (task, persistUpdate) =>
        resumePausedTask(task, persistUpdate, {
          headless: Boolean(headless),
        }),
      req.user.id
    );
    trackedPromise = trackExecutionPromise(id, resumePromise);
  } catch (error) {
    return next(error);
  } finally {
    activeControlOps.delete(id);
  }

  if (runAsyncMode && trackedPromise) {
    trackedPromise.catch((err) => {
      console.error(`[Async Resume Error] ${id}:`, err?.message || err);
    });
    return res.status(202).json({
      success: true,
      async: true,
      message: "Task resume started.",
      task: {
        ...existingRecord,
        status: "running",
        error: null,
      },
    });
  }

  try {
    const updatedTask = await trackedPromise;
    return res.status(200).json({
      success: true,
      message: "Task resumed and execution finished.",
      task: updatedTask,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/tasks/:id/stop
 * Safely terminates a running, paused, or pending task and cleans up its browser resources.
 */
export async function stopTaskById(req, res, next) {
  const { id } = req.params;
  if (activeControlOps.has(id)) {
    return res.status(409).json({
      success: false,
      message: "Another execution control request is already in progress for this task.",
    });
  }

  activeControlOps.add(id);
  try {
    const existing = await fetchTaskRecord(id, req.user.id);
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Task not found.",
      });
    }

    if (
      existing.status === "completed" ||
      existing.status === "failed" ||
      existing.status === "stopped"
    ) {
      return res.status(409).json({
        success: false,
        message: `Task has already finished (${existing.status}).`,
      });
    }

    requestTaskStop(id);
    const activePromise = activeExecutionPromises.get(id);

    if (activePromise) {
      await Promise.race([
        activePromise.catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
      const latest = await fetchTaskRecord(id, req.user.id);
      const isStopped = latest?.status === "stopped";
      return res.status(isStopped ? 200 : 202).json({
        success: true,
        pending: !isStopped,
        message: isStopped
          ? "Task stopped safely."
          : "Stop requested. Cleaning up active browser step...",
        task: latest,
      });
    }

    await closePausedBrowserSession(id, "stopped");
    await finalizePreviewSession(id, { finalStatus: "stopped" });

    const stoppedTask = await runWithTaskPersistence(
      id,
      async (_task, persistUpdate) =>
        persistUpdate({
          status: "stopped",
          error: null,
          logMessage: "Task stopped by user.",
        }),
      req.user.id
    );

    return res.status(200).json({
      success: true,
      pending: false,
      message: "Task stopped safely.",
      task: stoppedTask,
    });
  } catch (error) {
    return next(error);
  } finally {
    activeControlOps.delete(id);
  }
}