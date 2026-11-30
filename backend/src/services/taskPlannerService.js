import { generateStructuredJson } from "./geminiService.js";
import { TaskPlanSchema } from "../schemas/taskSchemas.js";
import { sanitizePreferencesForPrompt } from "./approvalService.js";

const TASK_PLANNER_SYSTEM_PROMPT = `
You are the Universal AI Task Planner of WebPilot AI, an autonomous browser agent.
Given a structured task understanding, design a practical, ordered step-by-step browser execution plan (2 to 8 steps).

Rules:
- If explicit target URLs are provided in the instruction, start with those. Otherwise start by querying DuckDuckGo (https://duckduckgo.com/) rather than search engines that frequently trigger automated bot CAPTCHAs, or navigate to relevant public domain websites dynamically suited to the request.
- NEVER hardcode fixed lists of websites, product brands, or job portals; derive search targets dynamically from Task Understanding.
- When requiresMultipleSites or requiresComparison is true:
  1. Search and gather options across at least 2-3 independent relevant websites (using tabs or sequential navigation).
  2. Open specific listing/product detail pages whenever possible to inspect exact specifications, variants, prices, availability, delivery/timeline, seller/organization, and exact direct URLs.
  3. Cross-compare findings, remove duplicates, flag unavailable/outdated options, compute price differences where numeric prices exist, and rank options by user fit.
- When requiresApplicationOrForm is true:
  1. First discover and extract matching opportunities/services and present them for user selection & approval (requiresApproval: true).
  2. After user approves an option, open that exact listing's actual Apply / Application / Careers form — NEVER navigate to or fill generic "Contact Us", "Support", or "Feedback" forms as a substitute for a job/internship application.
  3. Inspect ALL required fields AND required document uploads (e.g. Resume PDF) on the form at once, fill fields available in userProfile/uploadedDocuments, and if any fields or documents are missing, pause once with requiresApproval: true to ask the user for the full missing checklist at once; NEVER invent personal details.
  4. Always set requiresApproval: true before final submission, application, registration, booking, or checkout/payment.
- For product shopping/comparison tasks without explicit purchase approval: never place orders or initiate checkout; stop after comparing and ranking exact product pages.
- Never include passwords or raw secrets in plan descriptions.
- Return JSON matching the requested schema only.
`.trim();

/**
 * Generates a validated, ordered execution plan from a structured task understanding.
 * @param {{
 *   instruction: string,
 *   englishInstruction?: string,
 *   preferences?: Record<string, unknown>,
 *   structured: Record<string, unknown>
 * }} understanding
 */
export async function createTaskPlan(understanding, options = {}) {
  const safePreferences = sanitizePreferencesForPrompt(
    understanding.preferences ?? {}
  );
  const prompt = `
Original Instruction: "${understanding.instruction}"
${
  understanding.englishInstruction
    ? `Interpreted English Meaning: "${understanding.englishInstruction}"`
    : ""
}
User Preferences: ${JSON.stringify(safePreferences)}
Task Understanding: ${JSON.stringify(understanding.structured, null, 2)}

Generate an ordered browser execution plan for this task.
`.trim();

  const result = await generateStructuredJson(prompt, TaskPlanSchema, {
    systemInstruction: TASK_PLANNER_SYSTEM_PROMPT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  return {
    model: result.model,
    plan: result.data,
  };
}