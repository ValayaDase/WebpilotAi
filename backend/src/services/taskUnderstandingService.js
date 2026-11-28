import { generateStructuredJson } from "./geminiService.js";
import { TaskUnderstandingSchema } from "../schemas/taskSchemas.js";

const TASK_UNDERSTANDING_SYSTEM_PROMPT = `
You are the Task Understanding module of WebPilot AI, an autonomous browser agent.
Analyze the user's natural-language web instruction and preferences, and extract a structured task breakdown.

Rules:
- Be concise and accurate.
- Do not invent results or pretend the task has already been executed.
- Use user preferences (such as maxResults) when filling entities.
- Return JSON matching the requested schema only.
`.trim();

/**
 * Uses Gemini + Zod to convert a natural-language instruction into a validated structured object.
 * @param {string} instruction
 * @param {Record<string, unknown>} [preferences]
 */
export async function understandTask(instruction, preferences = {}) {
  const prompt = `
User Instruction: "${instruction.trim()}"
User Preferences: ${JSON.stringify(preferences)}
`.trim();

  const result = await generateStructuredJson(prompt, TaskUnderstandingSchema, {
    systemInstruction: TASK_UNDERSTANDING_SYSTEM_PROMPT,
  });

  return {
    instruction: instruction.trim(),
    preferences,
    model: result.model,
    structured: result.data,
  };
}