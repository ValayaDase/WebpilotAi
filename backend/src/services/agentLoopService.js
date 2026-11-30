import { generateStructuredJson } from "./geminiService.js";
import { createPlaywrightMcpClient } from "./playwrightMcpService.js";
import { AgentDecisionSchema } from "../schemas/taskSchemas.js";
import {
  assessActionRisk,
  detectAuthChallenge,
  isLoginPageObservation,
  sanitizePreferencesForPrompt,
} from "./approvalService.js";
import {
  clearPreviewHighlight,
  ensureStreamingStarted,
  finalizePreviewSession,
  markPreviewPaused,
  markPreviewResuming,
  preparePreviewSession,
  setPreviewHighlight,
  syncPreviewTarget,
} from "./browserPreviewService.js";
import { batchInspectUrls } from "./parallelResearchService.js";
import { buildProgressiveExtractedData } from "./dataExtractorService.js";

const MAX_SNAPSHOT_CHARS = 22000;
const HIGHLIGHT_PREVIEW_HOLD_MS = 220;

const pausedBrowserSessions = new Map();
const pausedUserSessions = new Map();
const executionControls = new Map();
const taskThinkControllers = new Map();
const activeBrowserClients = new Map();

const TOOL_ALLOWED_ARGS = {
  browser_navigate: new Set(["url"]),
  browser_navigate_back: new Set([]),
  browser_click: new Set(["target", "element", "doubleClick", "button", "modifiers"]),
  browser_type: new Set(["target", "element", "text", "submit", "slowly"]),
  browser_fill_form: new Set(["fields"]),
  browser_press_key: new Set(["key"]),
  browser_select_option: new Set(["target", "element", "values"]),
  browser_file_upload: new Set(["paths"]),
  browser_wait_for: new Set(["time", "text", "textGone"]),
  browser_tabs: new Set(["action", "index", "url", "isolatedContext"]),
  batch_inspect_urls: new Set(["urls"]),
};

const AUTH_ACTION_KEYWORDS =
  /\b(sign\s*in|log\s*in|login|sign\s*on|log\s*on|authenticate|verify\s*account|continue|next|submit|unlock|access)\b/i;

const SENSITIVE_FIELD_NAME_PATTERN =
  /\b(?:password|passcode|pin|otp|cvv|secret|token)\b/i;

function abortTaskControllers(taskId) {
  const controllers = taskThinkControllers.get(taskId);
  if (!controllers) return;
  for (const controller of controllers) {
    try {
      controller.abort();
    } catch {
      // Ignore abort listener failures
    }
  }
}

export function acquireTaskControlAbort(taskId) {
  const controller = new AbortController();
  if (!taskId) {
    return { signal: controller.signal, release: () => {} };
  }

  const currentSignal = getTaskControlSignal(taskId);
  if (currentSignal === "pause" || currentSignal === "stop") {
    controller.abort();
    return { signal: controller.signal, release: () => {} };
  }

  let controllers = taskThinkControllers.get(taskId);
  if (!controllers) {
    controllers = new Set();
    taskThinkControllers.set(taskId, controllers);
  }
  controllers.add(controller);

  const release = () => {
    const activeSet = taskThinkControllers.get(taskId);
    if (activeSet) {
      activeSet.delete(controller);
      if (activeSet.size === 0) {
        taskThinkControllers.delete(taskId);
      }
    }
  };

  return { signal: controller.signal, release };
}

function sleepInterruptible(ms, taskId) {
  if (ms <= 0) return Promise.resolve(true);
  const { signal, release } = acquireTaskControlAbort(taskId);
  if (signal.aborted) {
    release();
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      release();
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      release();
      resolve(true);
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function requestTaskPause(taskId) {
  if (!taskId) return;
  executionControls.set(taskId, { signal: "pause", requestedAt: Date.now() });
  abortTaskControllers(taskId);
}

export function requestTaskStop(taskId) {
  if (!taskId) return;
  executionControls.set(taskId, { signal: "stop", requestedAt: Date.now() });
  abortTaskControllers(taskId);
  const activeClient = activeBrowserClients.get(taskId);
  if (activeClient) {
    activeBrowserClients.delete(taskId);
    void activeClient.disconnect().catch(() => {});
  }
}

export function getTaskControlSignal(taskId) {
  return executionControls.get(taskId)?.signal ?? "none";
}

export function clearTaskControlSignal(taskId) {
  if (taskId) {
    executionControls.delete(taskId);
    taskThinkControllers.delete(taskId);
  }
}

export function hasPausedUserSession(taskId) {
  return Boolean(taskId && pausedUserSessions.has(taskId));
}

/**
 * Closes and removes any paused Playwright MCP session (HITL or user-paused) stored for a task.
 */
export async function closePausedBrowserSession(taskId, finalStatus = "failed") {
  if (!taskId) return;
  executionControls.delete(taskId);

  const hitlSession = pausedBrowserSessions.get(taskId);
  pausedBrowserSessions.delete(taskId);

  const userSession = pausedUserSessions.get(taskId);
  pausedUserSessions.delete(taskId);

  const session = hitlSession || userSession;
  if (!session) {
    return;
  }

  await finalizePreviewSession(taskId, {
    finalStatus,
    errorMessage:
      finalStatus === "stopped" ? "Task stopped by user." : "Browser session closed.",
  });

  try {
    await session.mcpClient?.disconnect();
  } catch {
    // Ignore cleanup failures for already-closed sessions
  }
}

const DECIDE_SYSTEM_PROMPT = `
You are the Universal Decision Engine of WebPilot AI inside an Observe -> Decide -> Act -> Verify browser loop.
You execute ANY real-world web task dynamically across domains (shopping & product comparisons, jobs/internships, courses, travel/hotels, bookings, registrations, research, or general browsing) without website-specific hardcoding.

Rules:
- Base every decision strictly on Observed Page State, Visited Pages, Execution Plan, and Action History.
- If no useful page is loaded yet, start via "browser_navigate" to an explicit URL from the task or use DuckDuckGo (https://duckduckgo.com/) with Task Understanding searchQueries. Prefer https://duckduckgo.com/ rather than google.com for general search because google.com often triggers automated bot CAPTCHAs; never try to solve or bypass a CAPTCHA — navigate away to an alternative accessible source if a search page is blocked.
- MULTI-SITE RESEARCH & PRODUCT COMPARISON:
  * Whenever requiresMultipleSites or requiresComparison is true, search and inspect MULTIPLE independent relevant websites (at least 2 distinct non-search websites) using "batch_inspect_urls" (fast parallel read-only inspection for up to 6 discovered listing/product/item URLs at once!), "browser_tabs", or "browser_navigate".
  * PREFER "batch_inspect_urls" with actionArgs.urls when you already have multiple candidate/detail/source URLs to verify prices, specs, ratings, availability, or internship details — it runs safely with controlled concurrency and avoids slow single-tab round-trips. NEVER pass login, checkout, or form-submission actions to "batch_inspect_urls".
  * DO NOT return decisionType: "complete" after checking only 1 website unless alternative sources were verified inaccessible.
  * Whenever search results appear, open specific item/listing/product detail pages to inspect exact direct URLs, variants, prices, specifications, ratings, availability, delivery/timelines, and seller/organization info rather than guessing from search snippets.
  * NEVER initiate checkout, purchase, or order placement on shopping/comparison requests unless user explicitly asked and HITL approves.
  * When the user asks to fill a cart on the best option and stop at checkout for approval: use "browser_click" / "browser_select_option" / "browser_fill_form" to add the best item to the cart, then emit "browser_click" on the Checkout/Proceed button with requiresApproval: true so it pauses cleanly for the user right before completing checkout.
  * When multiple supplier logins are provided in preferences.testAccounts or testAccount, use each site's matching username and "{{TEST_PASSWORD_1}}" / "{{TEST_PASSWORD_2}}" / "{{TEST_PASSWORD}}" placeholder cleanly to sign in on that site before comparing or filling carts.
- APPLICATIONS & FORM FILLING:
  * CRITICAL: When requiresApplicationOrForm is true (user wants to apply, register, book, or fill a form after approval), DO NOT return decisionType: "complete" right after listing options! Once candidate opportunities are observed, return decisionType: "request_user_input" with userPromptType: "select_option", candidateOptions (including exact observed URLs), and missingFields (for essential applicant fields missing from User Preferences userProfile).
  * NEVER USE CONTACT/SUPPORT FORMS FOR JOB APPLICATIONS: When applying for a job or internship, NEVER navigate to or fill generic "/contact", "Contact Us", "Support", "Feedback", or "Newsletter" forms as a substitute! Open ONLY the actual job/internship Apply or Application form for the selected listing. If no application form exists on that site, check another verified listing or explain via "cannot_complete".
  * ONE-SHOT MISSING DETAILS & DOCUMENTS CHECKLIST: Once the actual application/registration/booking form is open, inspect ALL required text fields, dropdowns, AND file upload inputs (<input type="file">, Resume PDF, Cover Letter, ID, etc.) across the visible form. Cross-check against preferences.userProfile and preferences.uploadedDocuments. If ANY essential fields or required documents are missing, return ONE single decisionType: "request_user_input" with userPromptType: "provide_details" listing ALL missing text fields AND all required document uploads (fieldType: "file", clear labels like "Resume PDF") together so the user provides/uploads everything at once! NEVER invent personal info, addresses, phone numbers, emails, resumes, or experience.
  * FILE UPLOADS: When a form has a file-upload control and the matching filePathPlaceholder (e.g. "{{DOC_PATH_RESUME}}") exists in preferences.uploadedDocuments: first click the file-upload input/button using "browser_click", then when the file chooser appears call "browser_file_upload" with actionArgs.paths: ["{{DOC_PATH_...}}"].
  * Fill available fields using "browser_fill_form" / "browser_type" / "browser_select_option", and never put submit/apply/checkout buttons inside "browser_fill_form" fields.
  * For final form submission, application submit, booking, or checkout: ALWAYS emit decisionType: "act" with toolName: "browser_click" targeting the Submit/Apply/Confirm button and set requiresApproval: true (never use request_user_input to ask for submit confirmation — clicking the button triggers human approval directly).
- SNAPSHOT REFS & SCHEMA:
  * Always pass exact target "[ref=eXX]" from the latest snapshot for click, type, select, and fill_form fields.
  * Set unused fields in actionArgs to null. When decisionType != "request_user_input", set userPromptType, promptReason, candidateOptions, and missingFields to null.
  * Never invent prices, URLs, ratings, credentials, OTP codes, or CAPTCHAs.
  * When all required evidence across websites has been observed, return decisionType: "complete" with a factual finalSummary mentioning what was verified and any gaps/unavailable items.
`.trim();

function collectSecrets(preferences = {}) {
  const secrets = [];
  const testAccount = preferences?.testAccount;
  if (testAccount && typeof testAccount === "object") {
    if (typeof testAccount.password === "string" && testAccount.password) {
      secrets.push(testAccount.password);
    }
  }
  if (Array.isArray(preferences?.testAccounts)) {
    for (const acct of preferences.testAccounts) {
      if (acct && typeof acct.password === "string" && acct.password) {
        secrets.push(acct.password);
      }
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

function maskSensitiveActionArgs(toolName, args, secrets) {
  const masked = maskSecretsInValue(args ?? {}, secrets);
  if (!masked || typeof masked !== "object") {
    return masked;
  }

  if (toolName === "browser_fill_form" && Array.isArray(masked.fields)) {
    return {
      ...masked,
      fields: masked.fields.map((field) => {
        const label = `${field?.name ?? ""} ${field?.element ?? ""}`;
        if (SENSITIVE_FIELD_NAME_PATTERN.test(label) && field?.value) {
          return { ...field, value: "***" };
        }
        return field;
      }),
    };
  }

  if (
    toolName === "browser_type" &&
    SENSITIVE_FIELD_NAME_PATTERN.test(String(masked.element ?? "")) &&
    masked.text
  ) {
    return { ...masked, text: "***" };
  }

  return masked;
}

function parsePageMeta(rawOutput) {
  const urlMatch = rawOutput.match(/Page URL:\s*(.+)/);
  const titleMatch = rawOutput.match(/Page Title:\s*(.+)/);
  return {
    pageUrl: urlMatch ? urlMatch[1].trim() : "",
    pageTitle: titleMatch ? titleMatch[1].trim() : "",
  };
}

function parseElementBoxes(rawOutput) {
  const boxes = new Map();
  const regex = /\[ref=([a-zA-Z0-9_-]+)\][^\n]*\[box=(-?\d+),(-?\d+),(\d+),(\d+)\]/g;
  for (const match of rawOutput.matchAll(regex)) {
    const [, ref, x, y, width, height] = match;
    boxes.set(ref, {
      x: Number(x),
      y: Number(y),
      width: Number(width),
      height: Number(height),
    });
  }
  return boxes;
}

const ACTION_HIGHLIGHT_LABELS = {
  browser_click: "Click",
  browser_type: "Type",
  browser_fill_form: "Fill",
  browser_select_option: "Select",
  browser_hover: "Hover",
};

function buildActionHighlightPayload(decision, observation) {
  const toolName = decision?.toolName;
  const actionLabel = ACTION_HIGHLIGHT_LABELS[toolName];
  const elementBoxes = observation?.elementBoxes;
  if (!actionLabel || !(elementBoxes instanceof Map)) {
    return null;
  }

  const args = decision.actionArgs ?? {};
  const highlights = [];

  if (toolName === "browser_fill_form" && Array.isArray(args.fields)) {
    for (const field of args.fields) {
      const box = field?.target ? elementBoxes.get(field.target) : null;
      if (box && box.width > 0 && box.height > 0) {
        highlights.push({
          target: field.target,
          label: `${actionLabel}: ${field.name || field.element || "Field"}`,
          ...box,
        });
      }
    }
  } else if (args.target) {
    const box = elementBoxes.get(args.target);
    if (box && box.width > 0 && box.height > 0) {
      highlights.push({
        target: args.target,
        label: `${actionLabel}: ${args.element || args.target}`,
        ...box,
      });
    }
  }

  if (!highlights.length) {
    return null;
  }

  return {
    action: toolName,
    highlights,
    viewport: { width: 1280, height: 800 },
  };
}

function parseObservationFromRawOutput(rawText) {
  if (typeof rawText !== "string" || !rawText.includes("Page URL:")) {
    return null;
  }
  const { pageUrl, pageTitle } = parsePageMeta(rawText);
  const elementBoxes = parseElementBoxes(rawText);
  const cleanSnapshot = rawText
    .replace(/\s*\[box=-?\d+,-?\d+,\d+,\d+\]/g, "")
    .slice(0, MAX_SNAPSHOT_CHARS);

  return {
    pageUrl,
    pageTitle,
    snapshotText: cleanSnapshot,
    elementBoxes,
  };
}

/**
 * 1. OBSERVE: Captures the current page URL, title, ARIA snapshot, and element boxes.
 */
async function observeBrowserState(mcpClient) {
  const result = await mcpClient.callTool("browser_snapshot", {});
  const rawText =
    typeof result.output === "string"
      ? result.output
      : JSON.stringify(result);
  return (
    parseObservationFromRawOutput(rawText) ?? {
      ...parsePageMeta(rawText),
      snapshotText: rawText
        .replace(/\s*\[box=-?\d+,-?\d+,\d+,\d+\]/g, "")
        .slice(0, MAX_SNAPSHOT_CHARS),
      elementBoxes: parseElementBoxes(rawText),
    }
  );
}

/**
 * 2. DECIDE: Asks Gemini for the next structured browser action.
 */
async function decideNextAction(taskContext, observation, history, options = {}) {
  const safePreferences = sanitizePreferencesForPrompt(
    taskContext.preferences ?? {}
  );
  const visitedPages = Array.isArray(options.visitedPages)
    ? options.visitedPages
    : [];
  const visitedSummary = visitedPages.length
    ? visitedPages.map((p) => `- ${p.pageUrl} (${p.pageTitle || "untitled"})`).join("\n")
    : "None yet";
  const englishHint =
    typeof taskContext.preferences?.voiceInput?.englishInstruction === "string"
      ? taskContext.preferences.voiceInput.englishInstruction
      : typeof taskContext.preferences?.englishInstruction === "string"
      ? taskContext.preferences.englishInstruction
      : "";

  const searchHosts = ["duckduckgo.com", "google.", "bing.com"];
  const distinctContentHosts = [
    ...new Set(
      visitedPages
        .map((p) => {
          try {
            return new URL(p.pageUrl).hostname.replace(/^www\./, "").toLowerCase();
          } catch {
            return "";
          }
        })
        .filter((h) => h && !searchHosts.some((sh) => h.includes(sh)))
    ),
  ];

  const guidanceNotes = [];
  if (
    taskContext.understanding?.requiresMultipleSites &&
    distinctContentHosts.length < 2 &&
    (options.cycle ?? 1) <= (options.maxCycles ?? 20) - 4
  ) {
    guidanceNotes.push(
      `Only ${distinctContentHosts.length} distinct non-search website(s) visited so far (${
        distinctContentHosts.join(", ") || "none"
      }). Navigate to/open at least 2 independent websites before finishing.`
    );
  }
  if (
    taskContext.understanding?.requiresApplicationOrForm &&
    !safePreferences?.selectedOption
  ) {
    guidanceNotes.push(
      `Application/form workflow requested after user approval: use decisionType="request_user_input" (userPromptType="select_option" with candidateOptions, or "provide_details" with missingFields) rather than finishing with "complete" before applying.`
    );
  }

  const compactHistory =
    history.length > 8
      ? [
          ...history.slice(0, -8).map((c) => ({
            cycle: c.cycle,
            tool: c.action?.tool,
            resultingUrl: c.resultingUrl,
            passed: c.verification?.passed,
            reason: c.verification?.reason,
          })),
          ...history.slice(-8),
        ]
      : history;

  const prompt = `
Task Instruction: "${taskContext.instruction}"
${englishHint ? `Interpreted English Goal: "${englishHint}"` : ""}
User Preferences & Profile: ${JSON.stringify(safePreferences)}
Task Understanding: ${JSON.stringify(taskContext.understanding ?? null)}
Execution Plan: ${JSON.stringify(taskContext.plan ?? null)}

Visited Pages So Far:
${visitedSummary || "None yet"}
${guidanceNotes.length ? `\nWorkflow Guidance:\n- ${guidanceNotes.join("\n- ")}` : ""}

Current Observed Page State:
- URL: ${observation.pageUrl || "none (blank page)"}
- Title: ${observation.pageTitle || "none"}
- Snapshot:
${observation.snapshotText}

Previous Cycles:
${JSON.stringify(compactHistory, null, 2)}

Decide the single next action, request_user_input (if waiting for choice or missing user details), or complete if the goal is satisfied.
`.trim();

  const { data } = await generateStructuredJson(prompt, AgentDecisionSchema, {
    systemInstruction: DECIDE_SYSTEM_PROMPT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  return data;
}

function resolveSecretPlaceholders(value, preferences = {}) {
  const singlePassword =
    preferences?.testAccount && typeof preferences.testAccount === "object"
      ? preferences.testAccount.password ?? ""
      : "";
  const multiAccounts = Array.isArray(preferences?.testAccounts)
    ? preferences.testAccounts
    : [];
  const fallbackPassword =
    singlePassword ||
    (multiAccounts[0] && typeof multiAccounts[0].password === "string"
      ? multiAccounts[0].password
      : "");

  const uploadedDocs =
    preferences?.uploadedDocuments &&
    typeof preferences.uploadedDocuments === "object"
      ? preferences.uploadedDocuments
      : {};

  if (typeof value === "string") {
    let resolved = value;
    if (fallbackPassword) {
      resolved = resolved.replaceAll("{{TEST_PASSWORD}}", fallbackPassword);
    }
    multiAccounts.forEach((acct, idx) => {
      if (acct && typeof acct.password === "string" && acct.password) {
        resolved = resolved.replaceAll(
          `{{TEST_PASSWORD_${idx + 1}}}`,
          acct.password
        );
      }
    });
    for (const [docKey, docInfo] of Object.entries(uploadedDocs)) {
      if (docInfo && typeof docInfo === "object" && docInfo.filePath) {
        const normalizedKey = docKey
          .replace(/[^a-zA-Z0-9_]/g, "_")
          .toUpperCase();
        resolved = resolved.replaceAll(
          `{{DOC_PATH_${normalizedKey}}}`,
          docInfo.filePath
        );
      }
    }
    return resolved;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveSecretPlaceholders(item, preferences));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveSecretPlaceholders(v, preferences);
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
    taskContext.preferences ?? {}
  );

  const toolResult = await mcpClient.callTool(toolName, resolvedArgs);
  return { toolName, cleanArgs, toolResult };
}

function isAuthAction(decision, approvedReason = "", observation = {}) {
  const toolName = decision?.toolName ?? "";
  if (toolName === "browser_type" && !decision?.actionArgs?.submit) {
    return false;
  }
  if (isLoginPageObservation(observation)) {
    return true;
  }
  const text = [
    approvedReason,
    decision?.actionArgs?.element,
  ]
    .filter((v) => typeof v === "string")
    .join(" ");
  return AUTH_ACTION_KEYWORDS.test(text);
}

const REDIRECT_OR_LOADING_URL_PATTERN =
  /\b(callback|sso|oauth|redirect|loading|authenticate)\b/i;

async function waitAndObserveAfterAction(
  mcpClient,
  beforeObs,
  shouldWaitForNav,
  taskId = null,
  inlineOutput = null
) {
  let afterObs =
    parseObservationFromRawOutput(inlineOutput) ??
    (await observeBrowserState(mcpClient));
  if (!shouldWaitForNav) {
    return afterObs;
  }

  const delays = [200, 450, 700];
  for (let attempt = 0; attempt < delays.length; attempt += 1) {
    const signal = getTaskControlSignal(taskId);
    if (signal === "stop" || signal === "pause") {
      break;
    }

    const urlChanged = afterObs.pageUrl !== beforeObs.pageUrl;
    const isTransientRedirect =
      urlChanged && REDIRECT_OR_LOADING_URL_PATTERN.test(afterObs.pageUrl);
    const settledOnNewPage =
      urlChanged && !isTransientRedirect && !isLoginPageObservation(afterObs);

    if (
      settledOnNewPage ||
      (afterObs.snapshotText !== beforeObs.snapshotText && !isTransientRedirect)
    ) {
      break;
    }
    try {
      const completedWait = await sleepInterruptible(delays[attempt], taskId);
      if (!completedWait) {
        break;
      }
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
  { isAuthAttempt = false } = {}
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

  if (isAuthAttempt) {
    const challengeAfter = detectAuthChallenge(afterObs);

    if (challengeAfter?.type === "captcha" || challengeAfter?.type === "mfa") {
      return {
        passed: true,
        pageChanged,
        challenge: challengeAfter,
        authenticated: false,
        reason: `${challengeAfter.type.toUpperCase()} challenge detected after authentication step ("${challengeAfter.matchedText}").`,
      };
    }

    if (challengeAfter?.type === "login_error") {
      return {
        passed: false,
        pageChanged,
        authError: challengeAfter.matchedText,
        authenticated: false,
        reason: `Authentication failed: "${challengeAfter.matchedText}" detected on page.`,
      };
    }

    const wasLoginPage = isLoginPageObservation(beforeObs);
    const stillLoginPage = isLoginPageObservation(afterObs);

    if (!stillLoginPage && pageChanged) {
      return {
        passed: true,
        pageChanged: true,
        authenticated: true,
        reason: urlChanged
          ? `Login verified: navigated to ${afterObs.pageUrl}`
          : "Login verified: page state updated past login screen.",
      };
    }

    if (wasLoginPage && stillLoginPage) {
      const hadPasswordBefore = /textbox\s+"[^"]*(?:password|passcode|pin)[^"]*"/i.test(
        beforeObs.snapshotText || ""
      );
      const hasPasswordAfter = /textbox\s+"[^"]*(?:password|passcode|pin)[^"]*"/i.test(
        afterObs.snapshotText || ""
      );

      // Multi-step login progressed from username/email screen to password screen
      if (!hadPasswordBefore && hasPasswordAfter && pageChanged) {
        return {
          passed: true,
          pageChanged: true,
          authenticated: false,
          reason: "Login progressed to password entry step.",
        };
      }

      if (!pageChanged) {
        return {
          passed: false,
          pageChanged: false,
          authenticated: false,
          reason:
            "Login action executed, but the page stayed on the login form without navigating.",
        };
      }
    }

    if (!pageChanged) {
      return {
        passed: false,
        pageChanged: false,
        authenticated: false,
        reason:
          "Login action executed, but the page did not navigate or update.",
      };
    }

    return {
      passed: true,
      pageChanged: true,
      authenticated: !stillLoginPage,
      reason: urlChanged
        ? `Navigated to ${afterObs.pageUrl}`
        : "Page content updated after authentication action.",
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
        const isSecret = SENSITIVE_FIELD_NAME_PATTERN.test(name);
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
  const onProgress = options.onProgress;
  const planSteps = Array.isArray(taskContext.plan?.steps)
    ? taskContext.plan.steps
    : [];
  const totalPlanSteps = planSteps.length;
  const progressiveItems = [];
  const unavailableSourceNotes = [];
  let completedSourcesCount = 0;
  let failedSourcesCount = 0;
  let lastCycleObservation = null;

  const emitProgress = async (
    phase,
    stepLabel,
    currentUrl,
    cycleNum = 0,
    partialExtractedData = undefined
  ) => {
    if (!onProgress) return;
    const effectiveTotal = totalPlanSteps || maxCycles;
    const idx =
      totalPlanSteps > 0
        ? Math.min(totalPlanSteps, Math.max(1, cycleNum || 1))
        : Math.min(effectiveTotal, Math.max(1, cycleNum || 1));
    try {
      await onProgress(
        {
          phase,
          currentStepIndex: idx,
          totalSteps: effectiveTotal,
          completedSteps:
            phase === "completed" ? effectiveTotal : Math.max(0, idx - 1),
          currentStepLabel:
            stepLabel ||
            planSteps[idx - 1]?.description ||
            `Executing step ${idx}`,
          currentUrl: currentUrl || null,
          cycle: cycleNum,
          maxCycles,
          completedSources: completedSourcesCount,
          failedSources: failedSourcesCount,
          partialItemsCount: progressiveItems.length,
        },
        partialExtractedData
      );
    } catch {
      // Progress emission errors should not interrupt browser execution
    }
  };
  const secrets = collectSecrets(taskContext.preferences ?? {});
  const hasTestAccount = Boolean(
    taskContext.preferences?.allowTestAccountLogin ||
      taskContext.preferences?.testAccount ||
      (Array.isArray(taskContext.preferences?.testAccounts) &&
        taskContext.preferences.testAccounts.length > 0)
  );
  let approvedActionRemaining = options.approvedAction ?? null;
  const approvedReason = options.approvedReason ?? "";
  const resumeFromUserPause = Boolean(options.resumeFromUserPause);

  let mcpClient = null;
  let keepSessionAlive = false;
  let finalOutcomeStatus = "failed";
  let finalErrorMessage = null;
  let savedSessionMeta = null;
  let cycles = Array.isArray(options.previousCycles)
    ? [...options.previousCycles]
    : [];
  let observations = [];
  const observationsByUrl = new Map();
  if (Array.isArray(options.previousObservations)) {
    for (const prevObs of options.previousObservations) {
      if (prevObs?.pageUrl && prevObs.pageUrl !== "about:blank") {
        observationsByUrl.set(prevObs.pageUrl, prevObs);
      }
    }
  }
  let consecutiveFailures = 0;
  let recoveryAttempts = 0;
  let authSubmitAttempts = cycles.filter(
    (c) => c?.verification?.isAuthAttempt
  ).length;
  let hasAuthenticated = cycles.some(
    (c) => c?.verification?.authenticated === true
  );
  let manualAuthPauseCount = cycles.filter(
    (c) => c?.action?.tool === "manual_auth_complete"
  ).length;

  const recordObservation = (obs) => {
    if (!obs || (!obs.pageUrl && !obs.snapshotText)) return;
    observations.push(obs);
    const url = (obs.pageUrl || "").trim();
    if (url && url !== "about:blank") {
      observationsByUrl.set(url, {
        pageUrl: url,
        pageTitle: obs.pageTitle || "",
        snapshotText: obs.snapshotText || "",
      });
      if (observationsByUrl.size > 12) {
        const oldestKey = observationsByUrl.keys().next().value;
        observationsByUrl.delete(oldestKey);
      }
    }
  };

  const toPublicObservations = () => {
    const distinct = Array.from(observationsByUrl.values()).slice(-10);
    if (distinct.length === 0) {
      return observations.slice(-3).map(({ pageUrl, pageTitle, snapshotText }) => ({
        pageUrl,
        pageTitle,
        snapshotText,
      }));
    }
    const lastIdx = distinct.length - 1;
    return distinct.map((obs, idx) => ({
      pageUrl: obs.pageUrl,
      pageTitle: obs.pageTitle,
      snapshotText: (obs.snapshotText || "").slice(
        0,
        idx >= lastIdx - 1 ? 14000 : 6500
      ),
    }));
  };

  const pauseForUserRequest = async ({ cycle, observation }) => {
    if (taskId) {
      pausedUserSessions.set(taskId, {
        mcpClient,
        headless: Boolean(headless),
        cycles: [...cycles],
        observations: toPublicObservations(),
        recoveryAttempts,
        consecutiveFailures,
        authSubmitAttempts,
        hasAuthenticated,
        manualAuthPauseCount,
        pausedAtUrl: observation?.pageUrl || "",
        pausedAt: Date.now(),
      });
      keepSessionAlive = true;
      await markPreviewPaused(taskId, {
        reason: "Task paused by user.",
        url: observation?.pageUrl || "",
        pauseType: "user",
      });
    }

    if (onCycleLog) {
      await onCycleLog(
        `Cycle ${cycle}: Task paused by user after ${cycles.length} completed step(s).`
      );
    }

    return {
      status: "paused",
      summary: "Task paused by user. Click Resume to continue from the exact step.",
      totalCycles: cycles.length,
      recoveryAttempts,
      cycles,
      observations: toPublicObservations(),
    };
  };

  const stopForUserRequest = async ({ cycle }) => {
    finalOutcomeStatus = "stopped";
    finalErrorMessage = "Task stopped by user.";
    if (onCycleLog) {
      await onCycleLog(`Cycle ${cycle}: Task stopped by user.`);
    }
    return {
      status: "stopped",
      summary: "Task stopped by user.",
      totalCycles: cycles.length,
      recoveryAttempts,
      cycles,
      observations: toPublicObservations(),
    };
  };

  const pauseForHumanApproval = async ({
    cycle,
    observation,
    tool,
    args,
    reason,
    thought,
    pausedForAuth,
    approvalKind = "confirm_action",
    candidateOptions = null,
    missingFields = null,
  }) => {
    const maskedArgs = maskSensitiveActionArgs(tool, args ?? {}, secrets);
    const reminderIntervalMinutes =
      typeof taskContext.preferences?.reminderMinutes === "number" &&
      taskContext.preferences.reminderMinutes > 0
        ? taskContext.preferences.reminderMinutes
        : 15;

    const pendingApproval = {
      approvalKind,
      action: {
        tool,
        args: maskedArgs,
      },
      ...(Array.isArray(candidateOptions) && candidateOptions.length > 0
        ? { candidateOptions }
        : {}),
      ...(Array.isArray(missingFields) && missingFields.length > 0
        ? { missingFields }
        : {}),
      filledFieldsPreview: extractFilledFieldsPreview(cycles),
      reason,
      thought,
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
        pausedForAuth: Boolean(pausedForAuth),
        observations: toPublicObservations(),
        pausedAt: Date.now(),
      });
      keepSessionAlive = true;
      await markPreviewPaused(taskId, {
        reason,
        url: observation.pageUrl,
        pauseType: "hitl",
      });
    }

    if (onCycleLog) {
      await onCycleLog(
        `Cycle ${cycle}: Paused as pending_form_approval (${approvalKind}) - ${reason}`
      );
    }

    return {
      status: "pending_form_approval",
      summary: reason,
      pendingApproval,
      totalCycles: cycle - 1,
      recoveryAttempts,
      cycles,
      observations: toPublicObservations(),
    };
  };

  try {
    if (getTaskControlSignal(taskId) === "stop") {
      return stopForUserRequest({ cycle: cycles.length + 1 });
    }
    if (resumeFromUserPause && taskId && pausedUserSessions.has(taskId)) {
      const savedUserSession = pausedUserSessions.get(taskId);
      pausedUserSessions.delete(taskId);
      try {
        await observeBrowserState(savedUserSession.mcpClient);
        mcpClient = savedUserSession.mcpClient;
        cycles = Array.isArray(savedUserSession.cycles)
          ? [...savedUserSession.cycles]
          : cycles;
        if (Array.isArray(savedUserSession.observations)) {
          for (const prevObs of savedUserSession.observations) {
            recordObservation(prevObs);
          }
        }
        recoveryAttempts = savedUserSession.recoveryAttempts ?? recoveryAttempts;
        consecutiveFailures = savedUserSession.consecutiveFailures ?? 0;
        authSubmitAttempts = savedUserSession.authSubmitAttempts ?? authSubmitAttempts;
        hasAuthenticated = Boolean(savedUserSession.hasAuthenticated);
        manualAuthPauseCount = savedUserSession.manualAuthPauseCount ?? manualAuthPauseCount;
        await markPreviewResuming(taskId, mcpClient.cdpPort);
        if (onCycleLog) {
          await onCycleLog(
            `Resumed existing Playwright session at ${savedUserSession.pausedAtUrl || "paused page"} (step ${cycles.length + 1}).`
          );
        }
      } catch {
        try {
          await savedUserSession.mcpClient?.disconnect();
        } catch {
          // Ignore disconnect errors on stale session
        }
      }
    } else if (approvedActionRemaining && taskId && pausedBrowserSessions.has(taskId)) {
      const savedSession = pausedBrowserSessions.get(taskId);
      pausedBrowserSessions.delete(taskId);
      try {
        await observeBrowserState(savedSession.mcpClient);
        mcpClient = savedSession.mcpClient;
        if (Array.isArray(savedSession.observations)) {
          for (const prevObs of savedSession.observations) {
            recordObservation(prevObs);
          }
        }
        savedSessionMeta = {
          pausedAtUrl: savedSession.pausedAtUrl || "",
          pausedForAuth: Boolean(savedSession.pausedForAuth),
        };
        await markPreviewResuming(taskId, mcpClient.cdpPort);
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
      if (approvedActionRemaining || resumeFromUserPause) {
        const sessionLostError = new Error(
          "Existing paused browser session is no longer active (server restarted or browser closed). Please re-run the task."
        );
        sessionLostError.status = 409;
        throw sessionLostError;
      }
      mcpClient = await createPlaywrightMcpClient({ headless, enableCdp: true });
      if (taskId) {
        preparePreviewSession(taskId, { cdpPort: mcpClient.cdpPort });
      }
    }

    if (taskId && mcpClient) {
      activeBrowserClients.set(taskId, mcpClient);
    }

    for (let cycle = cycles.length + 1; cycle <= maxCycles; cycle += 1) {
      const signalStart = getTaskControlSignal(taskId);
      if (signalStart === "stop") {
        return stopForUserRequest({ cycle });
      }
      if (signalStart === "pause") {
        const snapObs =
          lastCycleObservation ??
          (await observeBrowserState(mcpClient).catch(() => ({
            pageUrl: "",
            pageTitle: "",
            snapshotText: "",
          })));
        lastCycleObservation = null;
        return pauseForUserRequest({ cycle, observation: snapObs });
      }

      // 1. OBSERVE (reuse end-of-previous-cycle observation unless resumed or blank)
      const observation =
        lastCycleObservation ?? (await observeBrowserState(mcpClient));
      lastCycleObservation = null;
      recordObservation(observation);
      await emitProgress(
        "running",
        planSteps[Math.min(Math.max(0, cycle - 1), Math.max(0, totalPlanSteps - 1))]?.description ||
          `Observing ${observation.pageUrl || "browser state"}`,
        observation.pageUrl,
        cycle
      );

      if (taskId && mcpClient.cdpPort) {
        await ensureStreamingStarted(
          taskId,
          mcpClient.cdpPort,
          observation.pageUrl
        );
      }

      const signalAfterObserve = getTaskControlSignal(taskId);
      if (signalAfterObserve === "stop") {
        return stopForUserRequest({ cycle });
      }
      if (signalAfterObserve === "pause") {
        return pauseForUserRequest({ cycle, observation });
      }

      // Check if user manually completed login/MFA/CAPTCHA in the browser while paused
      if (
        approvedActionRemaining &&
        (savedSessionMeta?.pausedForAuth ||
          approvedActionRemaining.tool === "manual_auth_complete")
      ) {
        const activeChallenge = detectAuthChallenge(observation);
        const stillLoginPage = isLoginPageObservation(observation);

        if (approvedActionRemaining.tool === "manual_auth_complete") {
          const prevAttempt = Number(approvedActionRemaining.args?.attempt ?? 1);
          approvedActionRemaining = null;

          if (activeChallenge?.type === "login_error") {
            finalOutcomeStatus = "failed";
            finalErrorMessage = `Authentication failed: "${activeChallenge.matchedText}" detected on page.`;
            return {
              status: "failed",
              summary: finalErrorMessage,
              totalCycles: cycle,
              recoveryAttempts,
              cycles,
              observations: toPublicObservations(),
            };
          }

          if (!stillLoginPage || prevAttempt >= 2) {
            hasAuthenticated = true;
            manualAuthPauseCount += 1;
            const verification = {
              passed: true,
              pageChanged: true,
              authenticated: true,
              isAuthAttempt: true,
              reason: stillLoginPage
                ? `Manual verification approved by user on ${observation.pageUrl}; continuing task execution.`
                : `Authentication verified from browser state (${observation.pageUrl}).`,
            };
            cycles.push({
              cycle,
              observedUrl: savedSessionMeta?.pausedAtUrl || observation.pageUrl,
              thought: "Verified manual user authentication/confirmation in existing browser session.",
              action: { tool: "manual_auth_complete", args: { url: observation.pageUrl } },
              verification,
              resultingUrl: observation.pageUrl,
            });
            if (onCycleLog) {
              await onCycleLog(`Cycle ${cycle}: ${verification.reason}`);
            }
            continue;
          }

          if (!headless && prevAttempt < 2) {
            manualAuthPauseCount += 1;
            return pauseForHumanApproval({
              cycle,
              observation,
              tool: "manual_auth_complete",
              args: { url: observation.pageUrl, attempt: prevAttempt + 1 },
              reason: `Authentication or verification is still pending on ${observation.pageUrl || "current page"}. Complete sign-in in the browser window before clicking Approve & Submit.`,
              thought: "Waiting for user to finish authentication in the live browser.",
              pausedForAuth: true,
            });
          }

          finalOutcomeStatus = "failed";
          finalErrorMessage =
            "Authentication or verification was not completed in the browser.";
          return {
            status: "failed",
            summary: finalErrorMessage,
            totalCycles: cycle,
            recoveryAttempts,
            cycles,
            observations: toPublicObservations(),
          };
        }

        if (
          savedSessionMeta?.pausedAtUrl &&
          observation.pageUrl !== savedSessionMeta.pausedAtUrl &&
          !stillLoginPage &&
          (!activeChallenge || activeChallenge.type === "session_expired")
        ) {
          approvedActionRemaining = null;
          hasAuthenticated = true;
          const verification = {
            passed: true,
            pageChanged: true,
            authenticated: true,
            isAuthAttempt: true,
            reason: `Authentication already completed in browser (${observation.pageUrl}). Resuming remaining task.`,
          };
          cycles.push({
            cycle,
            observedUrl: savedSessionMeta.pausedAtUrl,
            thought: "User already completed authentication in the browser session.",
            action: { tool: "manual_auth_complete", args: { url: observation.pageUrl } },
            verification,
            resultingUrl: observation.pageUrl,
          });
          if (onCycleLog) {
            await onCycleLog(`Cycle ${cycle}: ${verification.reason}`);
          }
          continue;
        }
      }

      // Proactive detection of CAPTCHA, MFA, or expired session before asking Gemini to act
      const alreadyManuallyApprovedUrl = cycles.some(
        (c) =>
          c?.action?.tool === "manual_auth_complete" &&
          c?.resultingUrl === observation.pageUrl
      );
      if (!approvedActionRemaining && !alreadyManuallyApprovedUrl) {
        const pageChallenge = detectAuthChallenge(observation);
        const isSearchBlocker =
          pageChallenge?.type === "captcha" &&
          /google\.|bing\.com/i.test(observation.pageUrl || "") &&
          recoveryAttempts < 2 &&
          cycles.length <= 6;

        if (isSearchBlocker) {
          recoveryAttempts += 1;
          cycles.push({
            cycle,
            observedUrl: observation.pageUrl,
            thought:
              "Search engine presented a CAPTCHA wall; abandoning this search page and switching to an alternative accessible search engine or website without attempting to bypass CAPTCHA.",
            action: { tool: "search_engine_fallback", args: { url: observation.pageUrl } },
            verification: {
              passed: false,
              pageChanged: false,
              reason:
                "Blocked by search engine CAPTCHA; navigate directly to https://duckduckgo.com/ or a relevant public domain website instead.",
            },
            recoveryHint:
              "Navigate to https://duckduckgo.com/ or directly open an accessible domain site for this task.",
            resultingUrl: observation.pageUrl,
          });
          if (onCycleLog) {
            await onCycleLog(
              `Cycle ${cycle}: Search engine CAPTCHA encountered; switching to alternative search source.`
            );
          }
        } else if (pageChallenge?.type === "captcha" || pageChallenge?.type === "mfa") {
          const label =
            pageChallenge.type === "captcha"
              ? "CAPTCHA / human verification"
              : "Multi-factor authentication (MFA / OTP)";

          if (!headless && manualAuthPauseCount < 2) {
            manualAuthPauseCount += 1;
            return pauseForHumanApproval({
              cycle,
              observation,
              tool: "manual_auth_complete",
              args: { url: observation.pageUrl },
              reason: `${label} detected on ${observation.pageUrl || "current page"}. Complete verification in the browser window, then click Approve & Submit to resume.`,
              thought: `${label} requires direct human interaction.`,
              pausedForAuth: true,
            });
          }

          finalOutcomeStatus = "failed";
          finalErrorMessage = `Blocked by ${label} ("${pageChallenge.matchedText}") on ${observation.pageUrl}.`;
          return {
            status: "failed",
            summary: finalErrorMessage,
            totalCycles: cycle,
            recoveryAttempts,
            cycles,
            observations: toPublicObservations(),
          };
        }

        if (
          hasAuthenticated &&
          (pageChallenge?.type === "session_expired" ||
            isLoginPageObservation(observation)) &&
          (!hasTestAccount || authSubmitAttempts >= 2)
        ) {
          if (!headless && manualAuthPauseCount < 2) {
            manualAuthPauseCount += 1;
            return pauseForHumanApproval({
              cycle,
              observation,
              tool: "manual_auth_complete",
              args: { url: observation.pageUrl },
              reason: `Session expired or redirected to login on ${observation.pageUrl}. Please re-authenticate in the browser window, then click Approve & Submit to resume.`,
              thought: "Session expired mid-task and requires human re-authentication.",
              pausedForAuth: true,
            });
          }

          finalOutcomeStatus = "failed";
          finalErrorMessage = `Session expired or redirected to login on ${observation.pageUrl}.`;
          return {
            status: "failed",
            summary: finalErrorMessage,
            totalCycles: cycle,
            recoveryAttempts,
            cycles,
            observations: toPublicObservations(),
          };
        }
      }

      // 2. DECIDE (or execute pre-approved sensitive action / user choice on resume)
      let decision;
      let isPreApproved = false;

      if (approvedActionRemaining?.tool === "user_input_resolved") {
        const resArgs = approvedActionRemaining.args ?? {};
        approvedActionRemaining = null;
        const selectedOpt = resArgs.selectedOption ?? null;
        const providedObj = resArgs.providedFields ?? null;
        const logParts = [];
        if (selectedOpt?.title) {
          logParts.push(`Selected option: "${selectedOpt.title}"${selectedOpt.url ? ` (${selectedOpt.url})` : ""}`);
        }
        if (providedObj && Object.keys(providedObj).length > 0) {
          logParts.push(`Provided user fields: ${Object.keys(providedObj).join(", ")}`);
        }
        const summaryNote = logParts.join(" · ") || "User input confirmed.";
        cycles.push({
          cycle,
          observedUrl: observation.pageUrl,
          thought: summaryNote,
          action: {
            tool: "user_input_resolved",
            args: {
              approvalKind: resArgs.approvalKind ?? "confirm_action",
              ...(selectedOpt ? { selectedOption: selectedOpt } : {}),
              ...(providedObj ? { providedKeys: Object.keys(providedObj) } : {}),
            },
          },
          verification: {
            passed: true,
            pageChanged: false,
            reason: summaryNote,
          },
          resultingUrl: observation.pageUrl,
        });
        if (onCycleLog) {
          await onCycleLog(`Cycle ${cycle}: ${summaryNote}`);
        }

        if (
          selectedOpt?.url &&
          /^https?:\/\//i.test(selectedOpt.url) &&
          selectedOpt.url !== observation.pageUrl
        ) {
          decision = {
            thought: `Opening user-selected option: ${selectedOpt.title}`,
            decisionType: "act",
            toolName: "browser_navigate",
            actionArgs: { url: selectedOpt.url },
            finalSummary: null,
            requiresApproval: false,
          };
          isPreApproved = true;
        } else {
          continue;
        }
      } else if (approvedActionRemaining) {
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
        const { signal: thinkSignal, release } = acquireTaskControlAbort(taskId);
        const visitedPages = Array.from(observationsByUrl.values()).map(
          ({ pageUrl, pageTitle }) => ({ pageUrl, pageTitle })
        );
        try {
          decision = await decideNextAction(taskContext, observation, cycles, {
            signal: thinkSignal,
            visitedPages,
            cycle,
            maxCycles,
          });
        } catch (decideError) {
          const ctrlNow = getTaskControlSignal(taskId);
          if (ctrlNow === "stop") {
            return stopForUserRequest({ cycle });
          }
          if (
            ctrlNow === "pause" &&
            (decideError?.name === "AbortError" ||
              decideError?.category === "ABORTED")
          ) {
            return pauseForUserRequest({ cycle, observation });
          }
          throw decideError;
        } finally {
          release();
        }
      }

      const signalAfterDecide = getTaskControlSignal(taskId);
      if (signalAfterDecide === "stop") {
        return stopForUserRequest({ cycle });
      }
      if (signalAfterDecide === "pause") {
        return pauseForUserRequest({ cycle, observation });
      }

      if (decision.decisionType === "request_user_input") {
        const kind = decision.userPromptType || "confirm_action";
        return pauseForHumanApproval({
          cycle,
          observation,
          tool: "user_input_resolved",
          args: { url: observation.pageUrl, approvalKind: kind },
          reason:
            decision.promptReason ||
            decision.thought ||
            "Your input or selection is required before proceeding.",
          thought: decision.thought,
          pausedForAuth: false,
          approvalKind: kind,
          candidateOptions: decision.candidateOptions ?? [],
          missingFields: decision.missingFields ?? [],
        });
      }

      if (decision.decisionType !== "act") {
        const challengeNow = detectAuthChallenge(observation);
        const missingCredsOrChallenge =
          decision.decisionType === "cannot_complete" &&
          !headless &&
          manualAuthPauseCount < 2 &&
          challengeNow?.type !== "login_error" &&
          (isLoginPageObservation(observation) ||
            /\b(credential|login|sign\s*in|password|captcha|mfa|otp|2fa|auth)\b/i.test(
              `${decision.finalSummary ?? ""} ${decision.thought ?? ""}`
            ));

        if (missingCredsOrChallenge) {
          manualAuthPauseCount += 1;
          return pauseForHumanApproval({
            cycle,
            observation,
            tool: "manual_auth_complete",
            args: { url: observation.pageUrl },
            reason: `User authentication required on ${observation.pageUrl || "current page"}: ${decision.finalSummary || decision.thought} Sign in manually in the browser window, then click Approve & Submit to resume.`,
            thought: decision.thought,
            pausedForAuth: true,
          });
        }

        const finalStatus =
          decision.decisionType === "complete" ? "completed" : "failed";
        finalOutcomeStatus = finalStatus;
        finalErrorMessage =
          finalStatus === "failed"
            ? decision.finalSummary || decision.thought
            : null;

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
          observations: toPublicObservations(),
        };
      }

      // Check Human Approval gate before executing sensitive actions (form submit / checkout / login)
      if (!isPreApproved) {
        const risk = assessActionRisk(decision, taskContext, observation);
        if (risk.requiresApproval) {
          return pauseForHumanApproval({
            cycle,
            observation,
            tool: decision.toolName,
            args: decision.actionArgs ?? {},
            reason: risk.reason,
            thought: decision.thought,
            pausedForAuth: isAuthAction(decision, risk.reason, observation),
          });
        }
      }

      // 3. ACT (fast parallel read-only inspection OR highlighted interactive browser action)
      if (
        decision.toolName === "batch_inspect_urls" &&
        Array.isArray(decision.actionArgs?.urls) &&
        decision.actionArgs.urls.length > 0
      ) {
        const targetUrls = decision.actionArgs.urls.slice(0, 6);
        const { signal: batchSignal, release: releaseBatch } =
          acquireTaskControlAbort(taskId);
        let batchOutcome = null;
        try {
          if (onCycleLog) {
            await onCycleLog(
              `Cycle ${cycle}: Parallel inspection started for ${targetUrls.length} source URL(s) (max concurrency 3).`
            );
          }
          batchOutcome = await batchInspectUrls(targetUrls, {
            concurrency: 3,
            cachedObservations: observationsByUrl,
            signal: batchSignal,
            onSourceResult: async (outcome, doneCount, totalBatchCount) => {
              if (outcome.ok) {
                if (!outcome.cached) {
                  completedSourcesCount += 1;
                }
                recordObservation({
                  pageUrl: outcome.pageUrl || outcome.finalUrl || outcome.url,
                  pageTitle: outcome.pageTitle || "",
                  snapshotText: outcome.snapshotText || "",
                });
                if (outcome.quickItem) {
                  progressiveItems.push(outcome.quickItem);
                }
                const progressiveExtracted = buildProgressiveExtractedData(
                  progressiveItems,
                  {
                    understanding: taskContext.understanding ?? null,
                    preferences: taskContext.preferences ?? {},
                    unavailableNotes: unavailableSourceNotes,
                    completedSources: completedSourcesCount,
                    totalSources: totalBatchCount,
                  }
                );
                await emitProgress(
                  "running",
                  `Verified ${doneCount}/${totalBatchCount}: ${outcome.pageTitle || outcome.url}`,
                  outcome.finalUrl || outcome.url,
                  cycle,
                  progressiveExtracted
                );
              } else if (outcome.status !== "aborted") {
                failedSourcesCount += 1;
                const failNote = `${outcome.url} could not be accessed (${outcome.status}: ${outcome.error || "unavailable"}).`;
                if (!unavailableSourceNotes.includes(failNote)) {
                  unavailableSourceNotes.push(failNote);
                }
                const progressiveExtracted = buildProgressiveExtractedData(
                  progressiveItems,
                  {
                    understanding: taskContext.understanding ?? null,
                    preferences: taskContext.preferences ?? {},
                    unavailableNotes: unavailableSourceNotes,
                    completedSources: completedSourcesCount,
                    totalSources: totalBatchCount,
                  }
                );
                if (onCycleLog) {
                  await onCycleLog(`Source skipped (${outcome.status}): ${outcome.url}`);
                }
                await emitProgress(
                  "running",
                  `Inspected ${doneCount}/${totalBatchCount} (skipped unreachable ${outcome.url})`,
                  outcome.url,
                  cycle,
                  progressiveExtracted
                );
              }
            },
          });
        } finally {
          releaseBatch();
        }

        const ctrlAfterBatch = getTaskControlSignal(taskId);
        if (ctrlAfterBatch === "stop") {
          return stopForUserRequest({ cycle });
        }
        if (ctrlAfterBatch === "pause") {
          return pauseForUserRequest({ cycle, observation });
        }

        const okResults = (batchOutcome?.results ?? []).filter((r) => r.ok);
        const failResults = (batchOutcome?.results ?? []).filter((r) => !r.ok);
        const verification = {
          passed: okResults.length > 0,
          pageChanged: okResults.length > 0,
          reason: `Parallel batch inspected ${okResults.length}/${targetUrls.length} URL(s) cleanly${
            failResults.length ? ` (${failResults.length} unavailable/blocked)` : ""
          }.`,
        };
        if (!verification.passed) {
          consecutiveFailures += 1;
          recoveryAttempts += 1;
        } else {
          consecutiveFailures = 0;
        }

        lastCycleObservation = observation;
        cycles.push({
          cycle,
          observedUrl: observation.pageUrl,
          thought: decision.thought,
          action: {
            tool: "batch_inspect_urls",
            args: { urls: targetUrls },
          },
          verification,
          resultingUrl: okResults[0]?.finalUrl || observation.pageUrl,
        });

        if (onCycleLog) {
          await onCycleLog(`Cycle ${cycle}: batch_inspect_urls -> ${verification.reason}`);
        }
        continue;
      }

      let actionOutcome;
      let actionError = null;
      const highlightPayload = buildActionHighlightPayload(decision, observation);
      if (taskId && highlightPayload) {
        setPreviewHighlight(taskId, highlightPayload);
        const holdCompleted = await sleepInterruptible(
          HIGHLIGHT_PREVIEW_HOLD_MS,
          taskId
        );
        if (!holdCompleted) {
          clearPreviewHighlight(taskId);
          const ctrlNow = getTaskControlSignal(taskId);
          if (ctrlNow === "stop") {
            return stopForUserRequest({ cycle });
          }
          if (ctrlNow === "pause") {
            return pauseForUserRequest({ cycle, observation });
          }
        }
      }

      try {
        actionOutcome = await executeBrowserAction(
          mcpClient,
          decision,
          taskContext
        );
      } catch (err) {
        if (getTaskControlSignal(taskId) === "stop") {
          clearPreviewHighlight(taskId);
          return stopForUserRequest({ cycle });
        }
        actionError = err instanceof Error ? err.message : "Action threw an error.";
        actionOutcome = {
          toolName: decision.toolName,
          cleanArgs: decision.actionArgs ?? {},
          toolResult: { isError: true, output: actionError },
        };
      } finally {
        if (taskId && highlightPayload) {
          clearPreviewHighlight(taskId);
        }
      }

      if (getTaskControlSignal(taskId) === "stop") {
        return stopForUserRequest({ cycle });
      }

      // 4. VERIFY (wait for navigation/transition after interactive clicks/submits)
      const isInteractiveSubmitTool =
        actionOutcome.toolName === "browser_click" ||
        actionOutcome.toolName === "browser_press_key" ||
        (actionOutcome.toolName === "browser_type" &&
          Boolean(decision.actionArgs?.submit));
      const isAuthSubmit =
        isInteractiveSubmitTool &&
        isAuthAction(decision, isPreApproved ? approvedReason : "", observation);
      if (isAuthSubmit) {
        authSubmitAttempts += 1;
      }

      const shouldWaitForNav =
        isPreApproved ||
        isAuthSubmit ||
        actionOutcome.toolName === "browser_click" ||
        actionOutcome.toolName === "browser_press_key";
      const inlineToolOutput =
        typeof actionOutcome.toolResult?.output === "string"
          ? actionOutcome.toolResult.output
          : null;
      const afterObservation = await waitAndObserveAfterAction(
        mcpClient,
        observation,
        shouldWaitForNav && !actionOutcome.toolResult?.isError,
        taskId,
        inlineToolOutput
      );
      recordObservation(afterObservation);
      lastCycleObservation = afterObservation;
      if (
        afterObservation.pageUrl &&
        afterObservation.pageUrl !== "about:blank" &&
        afterObservation.pageUrl !== observation.pageUrl
      ) {
        completedSourcesCount += 1;
      }
      if (getTaskControlSignal(taskId) === "stop") {
        return stopForUserRequest({ cycle });
      }
      if (taskId && mcpClient.cdpPort) {
        await syncPreviewTarget(taskId, afterObservation.pageUrl);
      }
      const verification = verifyActionOutcome(
        observation,
        afterObservation,
        actionOutcome,
        { isAuthAttempt: isAuthSubmit }
      );
      if (isAuthSubmit) {
        verification.isAuthAttempt = true;
      }
      if (verification.authenticated) {
        hasAuthenticated = true;
      }

      let recoveryHint = null;
      if (!verification.passed) {
        consecutiveFailures += 1;
        recoveryAttempts += 1;
        recoveryHint =
          "Action failed. Re-inspect the latest snapshot refs or try an alternative navigation/selector.";

        await sleepInterruptible(500, taskId);
      } else {
        consecutiveFailures = 0;
      }

      const cycleRecord = {
        cycle,
        observedUrl: observation.pageUrl,
        thought: decision.thought,
        action: {
          tool: actionOutcome.toolName,
          args: maskSensitiveActionArgs(
            actionOutcome.toolName,
            actionOutcome.cleanArgs,
            secrets
          ),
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
      await emitProgress(
        "running",
        decision.thought || verification.reason,
        afterObservation.pageUrl,
        cycle
      );

      const signalEndCycle = getTaskControlSignal(taskId);
      if (signalEndCycle === "stop") {
        return stopForUserRequest({ cycle });
      }
      if (signalEndCycle === "pause") {
        return pauseForUserRequest({ cycle, observation: afterObservation });
      }

      // Handle MFA/CAPTCHA triggered immediately after submitting login
      if (verification.challenge && !headless && manualAuthPauseCount < 2) {
        manualAuthPauseCount += 1;
        return pauseForHumanApproval({
          cycle: cycle + 1,
          observation: afterObservation,
          tool: "manual_auth_complete",
          args: { url: afterObservation.pageUrl },
          reason: `${verification.challenge.type.toUpperCase()} verification required on ${afterObservation.pageUrl}. Complete verification in the browser window, then click Approve & Submit to resume.`,
          thought: verification.reason,
          pausedForAuth: true,
        });
      }

      // Stop immediately on explicit invalid-credentials auth failure or repeated login loop
      if (isAuthSubmit && verification.authError) {
        finalOutcomeStatus = "failed";
        finalErrorMessage = `Authentication failed on ${afterObservation.pageUrl || observation.pageUrl}: "${verification.authError}"`;
        return {
          status: "failed",
          summary: finalErrorMessage,
          totalCycles: cycle,
          recoveryAttempts,
          cycles,
          observations: toPublicObservations(),
        };
      }

      if (isAuthSubmit && !hasAuthenticated && authSubmitAttempts >= 3) {
        finalOutcomeStatus = "failed";
        finalErrorMessage = `Stopped to avoid a repeated login loop after ${authSubmitAttempts} authentication attempts.`;
        return {
          status: "failed",
          summary: finalErrorMessage,
          totalCycles: cycle,
          recoveryAttempts,
          cycles,
          observations: toPublicObservations(),
        };
      }

      if (consecutiveFailures >= maxConsecutiveFailures) {
        finalOutcomeStatus = "failed";
        finalErrorMessage = `Stopped after ${consecutiveFailures} consecutive browser action failures. Last error: ${verification.reason}`;
        return {
          status: "failed",
          summary: finalErrorMessage,
          totalCycles: cycle,
          recoveryAttempts,
          cycles,
          observations: toPublicObservations(),
        };
      }
    }

    finalOutcomeStatus = "failed";
    finalErrorMessage = `Stopped after reaching max cycles (${maxCycles}).`;
    return {
      status: "failed",
      summary: finalErrorMessage,
      totalCycles: maxCycles,
      recoveryAttempts,
      cycles,
      observations: toPublicObservations(),
    };
  } catch (err) {
    if (taskId && getTaskControlSignal(taskId) === "stop") {
      return stopForUserRequest({ cycle: cycles.length + 1 });
    }
    finalOutcomeStatus = "failed";
    finalErrorMessage = err instanceof Error ? err.message : "Browser loop failed.";
    throw err;
  } finally {
    if (taskId) {
      activeBrowserClients.delete(taskId);
      clearTaskControlSignal(taskId);
    }
    if (mcpClient && !keepSessionAlive) {
      if (taskId) {
        await finalizePreviewSession(taskId, {
          finalStatus: finalOutcomeStatus,
          errorMessage: finalErrorMessage,
        });
      }
      await mcpClient.disconnect().catch(() => {});
    }
  }
}

