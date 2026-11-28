import { generateStructuredJson } from "./geminiService.js";
import { createPlaywrightMcpClient } from "./playwrightMcpService.js";
import { AgentDecisionSchema } from "../schemas/taskSchemas.js";
import { assessActionRisk } from "./approvalService.js";

const MAX_SNAPSHOT_CHARS = 25000;

const pausedBrowserSessions = new Map();

const TOOL_ALLOWED_ARGS = {
  browser_navigate: new Set(["url"]),
  browser_navigate_back: new Set([]),
  browser_click: new Set(["target", "element", "doubleClick", "button", "modifiers"]),
  browser_type: new Set(["target", "element", "text", "submit", "slowly"]),
  browser_fill_form: new Set(["fields"]),
  browser_press_key: new Set(["key"]),
  browser_select_option: new Set(["target", "element", "values"]),
  browser_wait_for: new Set(["time", "text", "textGone"]),
  browser_tabs: new Set(["action", "index", "url", "isolatedContext"]),
};

const AUTH_ACTION_KEYWORDS =
  /\b(sign\s*in|log\s*in|login|authenticate|verify\s*account)\b/i;

const LOGIN_ERROR_KEYWORDS =
  /\b(invalid\s+(username|email|password|credentials)|incorrect\s+(username|password)|epic\s+sadface|authentication\s+failed|login\s+failed|wrong\s+password)\b/i;

/**
 * Closes and removes any paused Playwright MCP session stored for a task.
 */
export async function closePausedBrowserSession(taskId) {
  if (!taskId || !pausedBrowserSessions.has(taskId)) {
    return;
  }

  const session = pausedBrowserSessions.get(taskId);
  pausedBrowserSessions.delete(taskId);

  try {
    await session.mcpClient?.disconnect();
  } catch {
    // Ignore cleanup failures for already-closed sessions
  }
}

const DECIDE_SYSTEM_PROMPT = `
You are the decision engine of WebPilot AI inside an Observe -> Decide -> Act -> Verify browser loop.
You work the web the way a human does: navigating sites, comparing listings across tabs, filling multi-field forms, filling carts, and stopping right before final checkout/payment for human approval.

Rules:
- Base every decision strictly on the latest Observed Page State and Action History.
- Use "browser_navigate" first if no useful page is loaded yet.
- For multi-site tasks (e.g., comparing 3 supplier sites), use "browser_tabs" (action: "new" / "select" / "list") or navigate across sites, record findings, and return to the best supplier to fill the cart.
- Use "browser_fill_form" to fill multiple editable form inputs/dropdowns/checkboxes in one step (e.g., login forms, shipping/order forms, search filters), or "browser_type" for a single input field.
- Never put submit/login buttons (<button> or <input type="submit">) inside "browser_fill_form" fields; always click buttons separately using "browser_click".
- Always pass the exact element "target" (the [ref=eXX] value from the latest snapshot, e.g. "e12") for click, type, select, and fill_form fields.
- Set unused fields in actionArgs to null.
- When resuming after human approval (e.g., after Login succeeds), verify the updated page state and continue executing the remaining steps of the Execution Plan automatically.
- When you reach checkout / payment / order placement / final submission, flag requiresApproval: true on the checkout click/submit action so the human can approve it.
- When you have observed enough information to satisfy the goal (without checkout), return decisionType: "complete" with a clear comparison and finalSummary.
- If blocked by CAPTCHA or missing credentials, return decisionType: "cannot_complete" with the reason in finalSummary.
`.trim();

function collectSecrets(preferences = {}) {
  const secrets = [];
  const testAccount = preferences?.testAccount;
  if (testAccount && typeof testAccount === "object") {
    if (typeof testAccount.password === "string" && testAccount.password) {
      secrets.push(testAccount.password);
    }
  }
  return secrets;
}

function maskSecretsInValue(value, secrets) {
  if (!secrets.length) {
    return value;
  }
  if (typeof value === "string") {
    let masked = value;
    for (const secret of secrets) {
      masked = masked.split(secret).join("***");
    }
    return masked;
  }
  if (Array.isArray(value)) {
    return value.map((item) => maskSecretsInValue(item, secrets));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = maskSecretsInValue(v, secrets);
    }
    return out;
  }
  return value;
}

function parsePageMeta(rawOutput) {
  const urlMatch = rawOutput.match(/Page URL:\s*(.+)/);
  const titleMatch = rawOutput.match(/Page Title:\s*(.+)/);
  return {
    pageUrl: urlMatch ? urlMatch[1].trim() : "",
    pageTitle: titleMatch ? titleMatch[1].trim() : "",
  };
}

/**
 * 1. OBSERVE: Captures the current page URL, title, and ARIA snapshot.
 */
async function observeBrowserState(mcpClient) {
  const result = await mcpClient.callTool("browser_snapshot", {});
  const rawText =
    typeof result.output === "string"
      ? result.output
      : JSON.stringify(result);
  const { pageUrl, pageTitle } = parsePageMeta(rawText);

  return {
    pageUrl,
    pageTitle,
    snapshotText: rawText.slice(0, MAX_SNAPSHOT_CHARS),
  };
}

/**
 * 2. DECIDE: Asks Gemini for the next structured browser action.
 */
async function decideNextAction(taskContext, observation, history) {
  const safePreferences = { ...(taskContext.preferences ?? {}) };
  if (
    safePreferences.testAccount &&
    typeof safePreferences.testAccount === "object"
  ) {
    const acct = safePreferences.testAccount;
    safePreferences.testAccount = {
      username: acct.username || "",
      passwordHint: acct.password
        ? `Available in environment/secret placeholder "{{TEST_PASSWORD}}"`
        : "Not provided",
    };
  }

  const prompt = `
Task Instruction: "${taskContext.instruction}"
User Preferences: ${JSON.stringify(safePreferences)}
Task Understanding: ${JSON.stringify(taskContext.understanding ?? null)}
Execution Plan: ${JSON.stringify(taskContext.plan ?? null)}

Current Observed Page State:
- URL: ${observation.pageUrl || "none (blank page)"}
- Title: ${observation.pageTitle || "none"}
- Snapshot:
${observation.snapshotText}

Previous Cycles:
${JSON.stringify(history, null, 2)}

Decide the single next action (or complete if the goal is satisfied).
`.trim();

  const { data } = await generateStructuredJson(prompt, AgentDecisionSchema, {
    systemInstruction: DECIDE_SYSTEM_PROMPT,
  });

  return data;
}

function resolveSecretPlaceholders(value, testAccount) {
  const password =
    testAccount && typeof testAccount === "object"
      ? testAccount.password ?? ""
      : "";
  if (!password) {
    return value;
  }
  if (typeof value === "string") {
    return value.replaceAll("{{TEST_PASSWORD}}", password);
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveSecretPlaceholders(item, testAccount));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveSecretPlaceholders(v, testAccount);
    }
    return out;
  }
  return value;
}

/**
 * 3. ACT: Executes the chosen Playwright MCP tool with schema-valid non-null arguments.
 */
async function executeBrowserAction(mcpClient, decision, taskContext = {}) {
  const toolName = decision.toolName;
  if (!toolName) {
    throw new Error("Decision type 'act' requires a valid toolName.");
  }

  const rawArgs = decision.actionArgs ?? {};
  const allowedKeys = TOOL_ALLOWED_ARGS[toolName];
  const cleanArgs = {};

  for (const [key, value] of Object.entries(rawArgs)) {
    if (
      value !== null &&
      value !== undefined &&
      (!allowedKeys || allowedKeys.has(key))
    ) {
      cleanArgs[key] = value;
    }
  }

  // Clean nullable fields inside browser_fill_form items
  if (toolName === "browser_fill_form" && Array.isArray(cleanArgs.fields)) {
    cleanArgs.fields = cleanArgs.fields.map((field) => {
      const cleanedField = {
        target: field.target,
        name: field.name,
        type: field.type,
        value: field.value,
      };
      if (field.element) {
        cleanedField.element = field.element;
      }
      return cleanedField;
    });
  }

  const resolvedArgs = resolveSecretPlaceholders(
    cleanArgs,
    taskContext.preferences?.testAccount
  );

  const toolResult = await mcpClient.callTool(toolName, resolvedArgs);
  return { toolName, cleanArgs, toolResult };
}

function isAuthAction(decision, approvedReason = "") {
  const text = [
    approvedReason,
    decision?.thought,
    decision?.actionArgs?.element,
    decision?.actionArgs?.text,
  ]
    .filter((v) => typeof v === "string")
    .join(" ");
  return AUTH_ACTION_KEYWORDS.test(text);
}

async function waitAndObserveAfterAction(mcpClient, beforeObs, shouldWaitForNav) {
  let afterObs = await observeBrowserState(mcpClient);
  if (!shouldWaitForNav) {
    return afterObs;
  }

  // Give post-click / post-submit navigation or SPA transition time to settle
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (
      afterObs.pageUrl !== beforeObs.pageUrl ||
      (attempt > 0 && afterObs.snapshotText !== beforeObs.snapshotText)
    ) {
      break;
    }
    try {
      await mcpClient.callTool("browser_wait_for", { time: 1.5 });
      afterObs = await observeBrowserState(mcpClient);
    } catch {
      break;
    }
  }

  return afterObs;
}

/**
 * 4. VERIFY: Compares page state before and after acting to confirm progress.
 */
function verifyActionOutcome(
  beforeObs,
  afterObs,
  actionOutcome,
  { isApprovedAuth = false } = {}
) {
  if (actionOutcome.toolResult?.isError) {
    return {
      passed: false,
      pageChanged: false,
      reason: `Tool returned error: ${actionOutcome.toolResult.output || "Unknown error"}`,
    };
  }

  const urlChanged = beforeObs.pageUrl !== afterObs.pageUrl;
  const titleChanged = beforeObs.pageTitle !== afterObs.pageTitle;
  const snapshotChanged = beforeObs.snapshotText !== afterObs.snapshotText;
  const pageChanged = urlChanged || titleChanged || snapshotChanged;

  if (isApprovedAuth) {
    const hadErrorBefore = LOGIN_ERROR_KEYWORDS.test(beforeObs.snapshotText);
    const hasErrorAfter = LOGIN_ERROR_KEYWORDS.test(afterObs.snapshotText);

    if (!urlChanged && hasErrorAfter && !hadErrorBefore) {
      return {
        passed: false,
        pageChanged,
        reason:
          "Login action ran, but an authentication error message appeared on the page.",
      };
    }

    if (!pageChanged) {
      return {
        passed: false,
        pageChanged: false,
        reason:
          "Login button clicked, but the page did not navigate or update.",
      };
    }

    return {
      passed: true,
      pageChanged: true,
      reason: urlChanged
        ? `Login verified: navigated to ${afterObs.pageUrl}`
        : "Login verified: page state updated after authentication.",
    };
  }

  return {
    passed: true,
    pageChanged,
    reason: urlChanged
      ? `Navigated to ${afterObs.pageUrl}`
      : snapshotChanged
      ? "Page content updated after action."
      : "Action ran, page state stayed the same.",
  };
}

function extractFilledFieldsPreview(cycles = []) {
  const byName = new Map();
  for (const cycle of cycles) {
    if (
      cycle?.verification?.passed !== false &&
      cycle?.action?.tool === "browser_fill_form" &&
      Array.isArray(cycle?.action?.args?.fields)
    ) {
      for (const field of cycle.action.args.fields) {
        const name = String(field.name || "").trim();
        if (!name) continue;
        const isSecret = /password|passcode|pin|otp|cvv|secret/i.test(name);
        byName.set(name, {
          name,
          value: isSecret && field.value ? "***" : field.value,
        });
      }
    }
  }
  return Array.from(byName.values());
}

/**
 * Runs the full Observe -> Decide -> Act -> Verify loop for a task.
 */
export async function runObserveDecideActVerifyLoop(taskContext, options = {}) {
  const taskId = taskContext?.id;
  const headless = options.headless ?? false;
  const maxCycles = options.maxCycles ?? 20;
  const maxConsecutiveFailures = options.maxConsecutiveFailures ?? 3;
  const onCycleLog = options.onCycleLog;
  const secrets = collectSecrets(taskContext.preferences ?? {});
  let approvedActionRemaining = options.approvedAction ?? null;
  const approvedReason = options.approvedReason ?? "";

  let mcpClient = null;
  let keepSessionAlive = false;
  const cycles = Array.isArray(options.previousCycles)
    ? [...options.previousCycles]
    : [];
  const observations = [];
  let consecutiveFailures = 0;
  let recoveryAttempts = 0;

  try {
    if (approvedActionRemaining && taskId && pausedBrowserSessions.has(taskId)) {
      const savedSession = pausedBrowserSessions.get(taskId);
      pausedBrowserSessions.delete(taskId);
      try {
        await observeBrowserState(savedSession.mcpClient);
        mcpClient = savedSession.mcpClient;
        if (onCycleLog) {
          await onCycleLog(
            `Resuming existing Playwright session at ${savedSession.pausedAtUrl || "paused page"}.`
          );
        }
      } catch {
        try {
          await savedSession.mcpClient?.disconnect();
        } catch {
          // Ignore disconnect errors on stale session
        }
      }
    }

    if (!mcpClient) {
      if (taskId) {
        await closePausedBrowserSession(taskId);
      }
      if (approvedActionRemaining) {
        const sessionLostError = new Error(
          "Existing paused browser session is no longer active (server restarted or browser closed). Please re-run the task."
        );
        sessionLostError.status = 409;
        throw sessionLostError;
      }
      mcpClient = await createPlaywrightMcpClient({ headless });
    }

    for (let cycle = cycles.length + 1; cycle <= maxCycles; cycle += 1) {
      // 1. OBSERVE
      const observation = await observeBrowserState(mcpClient);
      if (observation.pageUrl || observation.snapshotText) {
        observations.push(observation);
      }

      // 2. DECIDE (or execute pre-approved sensitive action on resume)
      let decision;
      let isPreApproved = false;

      if (approvedActionRemaining) {
        decision = {
          thought: "Executing human-approved action in the existing browser session.",
          decisionType: "act",
          toolName: approvedActionRemaining.tool,
          actionArgs: approvedActionRemaining.args ?? {},
          finalSummary: null,
          requiresApproval: false,
        };
        isPreApproved = true;
        approvedActionRemaining = null;
      } else {
        decision = await decideNextAction(taskContext, observation, cycles);
      }

      if (decision.decisionType !== "act") {
        const finalStatus =
          decision.decisionType === "complete" ? "completed" : "failed";

        if (onCycleLog) {
          await onCycleLog(
            `Cycle ${cycle}: ${decision.decisionType} - ${decision.thought}`
          );
        }

        return {
          status: finalStatus,
          summary: decision.finalSummary || decision.thought,
          totalCycles: cycle,
          recoveryAttempts,
          cycles,
          observations: observations.slice(-3),
        };
      }

      // Check Human Approval gate before executing sensitive actions (form submit / checkout)
      if (!isPreApproved) {
        const risk = assessActionRisk(decision, taskContext);
        if (risk.requiresApproval) {
          const maskedArgs = maskSecretsInValue(
            decision.actionArgs ?? {},
            secrets
          );
          const reminderIntervalMinutes =
            typeof taskContext.preferences?.reminderMinutes === "number" &&
            taskContext.preferences.reminderMinutes > 0
              ? taskContext.preferences.reminderMinutes
              : 15;

          const pendingApproval = {
            action: {
              tool: decision.toolName,
              args: maskedArgs,
            },
            filledFieldsPreview: extractFilledFieldsPreview(cycles),
            reason: risk.reason,
            thought: decision.thought,
            decision: "pending",
            reminderCount: 0,
            lastReminderAt: null,
            reminderIntervalMinutes,
            requestedAt: new Date().toISOString(),
            resolvedAt: null,
          };

          if (taskId) {
            pausedBrowserSessions.set(taskId, {
              mcpClient,
              headless: Boolean(headless),
              pausedAtUrl: observation.pageUrl,
              pausedAt: Date.now(),
            });
            keepSessionAlive = true;
          }

          if (onCycleLog) {
            await onCycleLog(
              `Cycle ${cycle}: Paused as pending_form_approval - ${risk.reason}`
            );
          }

          return {
            status: "pending_form_approval",
            summary: risk.reason,
            pendingApproval,
            totalCycles: cycle - 1,
            recoveryAttempts,
            cycles,
            observations: observations.slice(-3),
          };
        }
      }

      // 3. ACT (with error recovery so one failed action does not crash the task)
      let actionOutcome;
      let actionError = null;
      try {
        actionOutcome = await executeBrowserAction(
          mcpClient,
          decision,
          taskContext
        );
      } catch (err) {
        actionError = err instanceof Error ? err.message : "Action threw an error.";
        actionOutcome = {
          toolName: decision.toolName,
          cleanArgs: decision.actionArgs ?? {},
          toolResult: { isError: true, output: actionError },
        };
      }

      // 4. VERIFY (wait for navigation/transition after pre-approved submit/login actions)
      const isApprovedAuth =
        isPreApproved && isAuthAction(decision, approvedReason);
      const shouldWaitForNav =
        isPreApproved ||
        actionOutcome.toolName === "browser_click" ||
        actionOutcome.toolName === "browser_press_key";
      const afterObservation = await waitAndObserveAfterAction(
        mcpClient,
        observation,
        shouldWaitForNav && !actionOutcome.toolResult?.isError
      );
      const verification = verifyActionOutcome(
        observation,
        afterObservation,
        actionOutcome,
        { isApprovedAuth }
      );

      let recoveryHint = null;
      if (!verification.passed) {
        consecutiveFailures += 1;
        recoveryAttempts += 1;
        recoveryHint =
          "Action failed. Re-inspect the latest snapshot refs or try an alternative navigation/selector.";

        // Wait briefly for dynamic page transitions before the next Observe cycle
        try {
          await mcpClient.callTool("browser_wait_for", { time: 1 });
        } catch {
          // Ignore wait failures during recovery
        }
      } else {
        consecutiveFailures = 0;
      }

      const cycleRecord = {
        cycle,
        observedUrl: observation.pageUrl,
        thought: decision.thought,
        action: {
          tool: actionOutcome.toolName,
          args: maskSecretsInValue(actionOutcome.cleanArgs, secrets),
        },
        verification,
        ...(recoveryHint ? { recoveryHint } : {}),
        resultingUrl: afterObservation.pageUrl,
      };

      cycles.push(cycleRecord);

      if (onCycleLog) {
        await onCycleLog(
          `Cycle ${cycle}: ${actionOutcome.toolName} -> ${verification.reason}`
        );
      }

      if (consecutiveFailures >= maxConsecutiveFailures) {
        return {
          status: "failed",
          summary: `Stopped after ${consecutiveFailures} consecutive browser action failures. Last error: ${verification.reason}`,
          totalCycles: cycle,
          recoveryAttempts,
          cycles,
          observations: observations.slice(-3),
        };
      }
    }

    return {
      status: "failed",
      summary: `Stopped after reaching max cycles (${maxCycles}).`,
      totalCycles: maxCycles,
      recoveryAttempts,
      cycles,
      observations: observations.slice(-3),
    };
  } finally {
    if (mcpClient && !keepSessionAlive) {
      await mcpClient.disconnect();
    }
  }
}

