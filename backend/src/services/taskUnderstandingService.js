import { generateStructuredJson } from "./geminiService.js";
import { TaskUnderstandingSchema } from "../schemas/taskSchemas.js";
import { sanitizePreferencesForPrompt } from "./approvalService.js";

const TASK_UNDERSTANDING_SYSTEM_PROMPT = `
You are the Universal Task Understanding module of WebPilot AI, an autonomous multi-domain browser agent.
Analyze ANY user instruction (across shopping, jobs/internships, courses, travel/hotels, bookings, services, research, registrations, form filling, or extraction) and produce an accurate structured understanding.

Rules:
- If the instruction is in Marathi, Hindi, mixed Hinglish/Marathinglish, or another language, interpret its exact intent accurately and write the structured goal in clear English.
- If preferences includes an interpreted englishInstruction, rely on BOTH the original instruction and interpreted English meaning without dropping budgets, quantities, locations, variants, or safety constraints.
- Never hardcode or bias toward any single website or brand unless specified by the user; generate universal, effective searchQueries dynamically tailored to the request.
- Set requiresMultipleSites: true when the user asks to find, compare, research, or recommend across sources, options, listings, or shopping sites (or when cross-checking multiple sources improves reliability).
- Set requiresComparison: true when products, options, prices, or opportunities must be compared or ranked.
- Set requiresApplicationOrForm: true when the user asks to apply, register, book, submit, or fill a form.
- Populate comparisonCriteria dynamically from the request (e.g., ["price", "variant", "specifications", "rating", "availability", "delivery", "seller"] or ["stipend", "location", "skills", "duration", "source"]).
- Populate requiredUserFields if the request involves forms/applications (e.g., ["fullName", "email", "phone", "resumeOrPortfolio"]); empty array otherwise.
- Do not invent results or pretend the task has already been executed.
- Never include passwords or raw secrets in any output field.
- Return JSON matching the requested schema only.
`.trim();

/**
 * Uses Gemini + Zod to convert a natural-language instruction into a validated structured object.
 * @param {string} instruction
 * @param {Record<string, unknown>} [preferences]
 */
export async function understandTask(
  instruction,
  preferences = {},
  options = {}
) {
  const safePreferences = sanitizePreferencesForPrompt(preferences);
  const englishHint =
    typeof preferences?.voiceInput?.englishInstruction === "string"
      ? preferences.voiceInput.englishInstruction.trim()
      : typeof preferences?.englishInstruction === "string"
      ? preferences.englishInstruction.trim()
      : "";

  const prompt = `
User Instruction: "${instruction.trim()}"
${englishHint ? `Interpreted English Meaning: "${englishHint}"` : ""}
User Preferences: ${JSON.stringify(safePreferences)}
`.trim();

  const result = await generateStructuredJson(prompt, TaskUnderstandingSchema, {
    systemInstruction: TASK_UNDERSTANDING_SYSTEM_PROMPT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  return {
    instruction: instruction.trim(),
    ...(englishHint ? { englishInstruction: englishHint } : {}),
    preferences,
    model: result.model,
    structured: result.data,
  };
}