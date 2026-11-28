import { generateStructuredJson } from "./geminiService.js";
import { createPlaywrightMcpClient } from "./playwrightMcpService.js";
import { AgentDecisionSchema } from "../schemas/taskSchemas.js";
import { assessActionRisk } from "./approvalService.js";

const DECIDE_SYSTEM_PROMPT = `
You are the decision engine of WebPilot AI inside an Observe -> Decide -> Act -> Verify browser loop.

Rules:
- Base every decision strictly on the latest Observed Page State and Action History.
- Use "browser_navigate" first if no useful page is loaded yet.
- For "browser_click" or "browser_type", pass exact "ref" and "element" from the current snapshot.
- Set unused fields in actionArgs to null.
- When you have observed enough information to satisfy the goal, return decisionType: "complete" with a clear finalSummary.
- If blocked by login, CAPTCHA, or repeated failures, return decisionType: "cannot_complete" with the reason in finalSummary.
`.trim();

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
    snapshotText: rawText.slice(0, 3500),
  };
}

/**
 * 2. DECIDE: Asks Gemini for the next structured browser action.
 */
async function decideNextAction(taskContext, observation, history) {
  const prompt = `
Task Instruction: "${taskContext.instruction}"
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

/**
 * 3. ACT: Executes the chosen Playwright MCP tool with non-null arguments.
 */
async function executeBrowserAction(mcpClient, decision) {
  const toolName = decision.toolName;
  if (!toolName) {
    throw new Error("Decision type 'act' requires a valid toolName.");
  }

  const rawArgs = decision.actionArgs ?? {};
  const cleanArgs = {};

  for (const [key, value] of Object.entries(rawArgs)) {
    if (value !== null && value !== undefined) {
      cleanArgs[key] = value;
    }
  }

  const toolResult = await mcpClient.callTool(toolName, cleanArgs);
  return { toolName, cleanArgs, toolResult };
}

/**
 * 4. VERIFY: Compares page state before and after acting to confirm progress.
 */
function verifyActionOutcome(beforeObs, afterObs, actionOutcome) {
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

/**
 * Runs the full Observe -> Decide -> Act -> Verify loop for a task.
 */
export async function runObserveDecideActVerifyLoop(taskContext, options = {}) {
  const headless = options.headless ?? false;
  const maxCycles = options.maxCycles ?? 6;
  const maxConsecutiveFailures = options.maxConsecutiveFailures ?? 3;
  const onCycleLog = options.onCycleLog;
  let approvedActionRemaining = options.approvedAction ?? null;

  let mcpClient = null;
  const cycles = Array.isArray(options.previousCycles)
    ? [...options.previousCycles]
    : [];
  const observations = [];
  let consecutiveFailures = 0;
  let recoveryAttempts = 0;

  try {
    mcpClient = await createPlaywrightMcpClient({ headless });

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
          thought: "Executing human-approved sensitive action.",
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

      // Check Human Approval gate before executing sensitive actions
      if (!isPreApproved) {
        const risk = assessActionRisk(decision);
        if (risk.requiresApproval) {
          const pendingApproval = {
            action: {
              tool: decision.toolName,
              args: decision.actionArgs ?? {},
            },
            reason: risk.reason,
            thought: decision.thought,
            decision: "pending",
            requestedAt: new Date().toISOString(),
            resolvedAt: null,
          };

          if (onCycleLog) {
            await onCycleLog(
              `Cycle ${cycle}: Paused for human approval - ${risk.reason}`
            );
          }

          return {
            status: "awaiting_approval",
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
        actionOutcome = await executeBrowserAction(mcpClient, decision);
      } catch (err) {
        actionError = err instanceof Error ? err.message : "Action threw an error.";
        actionOutcome = {
          toolName: decision.toolName,
          cleanArgs: decision.actionArgs ?? {},
          toolResult: { isError: true, output: actionError },
        };
      }

      // 4. VERIFY
      const afterObservation = await observeBrowserState(mcpClient);
      const verification = verifyActionOutcome(
        observation,
        afterObservation,
        actionOutcome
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
          args: actionOutcome.cleanArgs,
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
    if (mcpClient) {
      await mcpClient.disconnect();
    }
  }
}

