import crypto from "node:crypto";
import Task from "../models/Task.js";
import { isDatabaseConnected } from "../config/db.js";
import { understandTask } from "../services/taskUnderstandingService.js";
import { createTaskPlan } from "../services/taskPlannerService.js";
import {
  executeTaskWithBrowser,
  orchestrateTask,
  resolveTaskApproval,
} from "../services/agentOrchestrator.js";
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

// In-memory store used when MongoDB is not configured or connected.
const inMemoryTasks = [];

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

    const taskId = `task_${crypto.randomUUID()}`;
    const trimmedInstruction = instruction.trim();

    if (isDatabaseConnected()) {
      const created = await Task.create({
        taskId,
        instruction: trimmedInstruction,
        status: "pending",
        preferences: normalizedPreferences,
      });

      return res.status(201).json({
        success: true,
        message: "Task queued successfully.",
        task: created.toJSON(),
      });
    }

    const task = {
      id: taskId,
      instruction: trimmedInstruction,
      status: "pending",
      preferences: normalizedPreferences,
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
 */
export async function getTasks(_req, res, next) {
  try {
    if (isDatabaseConnected()) {
      const docs = await Task.find().sort({ createdAt: -1 }).exec();
      const tasks = docs.map((doc) => doc.toJSON());

      return res.status(200).json({
        success: true,
        count: tasks.length,
        tasks,
      });
    }

    return res.status(200).json({
      success: true,
      count: inMemoryTasks.length,
      tasks: [...inMemoryTasks],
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
      const doc = await Task.findOne({ taskId: id }).exec();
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

    const task = inMemoryTasks.find((item) => item.id === id);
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

async function runWithTaskPersistence(id, runner) {
  if (isDatabaseConnected()) {
    const doc = await Task.findOne({ taskId: id }).exec();
    if (!doc) {
      return null;
    }

    const persistUpdate = async ({
      status,
      understanding,
      plan,
      result,
      pendingApproval,
      error,
      logMessage,
    }) => {
      if (status !== undefined) doc.status = status;
      if (understanding !== undefined) doc.understanding = understanding;
      if (plan !== undefined) doc.plan = plan;
      if (result !== undefined) doc.result = result;
      if (pendingApproval !== undefined) doc.pendingApproval = pendingApproval;
      if (error !== undefined) doc.error = error;
      if (logMessage) {
        doc.logs.push({ message: logMessage, timestamp: new Date() });
      }
      await doc.save();
      return doc.toJSON();
    };

    return runner(
      { ...doc.toJSON(), preferences: doc.preferences ?? {} },
      persistUpdate
    );
  }

  const task = inMemoryTasks.find((item) => item.id === id);
  if (!task) {
    return null;
  }

  task.logs = task.logs ?? [];

  const persistUpdate = async ({
    status,
    understanding,
    plan,
    result,
    pendingApproval,
    error,
    logMessage,
  }) => {
    if (status !== undefined) task.status = status;
    if (understanding !== undefined) task.understanding = understanding;
    if (plan !== undefined) task.plan = plan;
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
      (task, persistUpdate) => orchestrateTask(task, persistUpdate)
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
    const { headless = false } = req.body ?? {};
    const executedTask = await runWithTaskPersistence(
      req.params.id,
      (task, persistUpdate) =>
        executeTaskWithBrowser(task, persistUpdate, {
          headless: Boolean(headless),
        })
    );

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
    const { approved, comment = "", headless = false } = req.body ?? {};

    if (typeof approved !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Field 'approved' must be a boolean (true or false).",
      });
    }

    const updatedTask = await runWithTaskPersistence(
      req.params.id,
      (task, persistUpdate) =>
        resolveTaskApproval(
          task,
          { approved, comment: typeof comment === "string" ? comment : "" },
          persistUpdate,
          { headless: Boolean(headless) }
        )
    );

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
export async function getPendingApprovals(_req, res, next) {
  try {
    const statuses = ["pending_form_approval", "awaiting_approval"];

    if (isDatabaseConnected()) {
      const docs = await Task.find({ status: { $in: statuses } })
        .sort({ updatedAt: -1 })
        .exec();
      const tasks = docs.map((doc) => doc.toJSON());

      return res.status(200).json({
        success: true,
        count: tasks.length,
        tasks,
      });
    }

    const tasks = inMemoryTasks.filter((item) => statuses.includes(item.status));
    return res.status(200).json({
      success: true,
      count: tasks.length,
      tasks,
    });
  } catch (error) {
    return next(error);
  }
}