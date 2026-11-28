import { generateStructuredJson } from "./geminiService.js";
import { TaskPlanSchema } from "../schemas/taskSchemas.js";

const TASK_PLANNER_SYSTEM_PROMPT = `
You are the AI Task Planner module of WebPilot AI, an autonomous browser agent.
Given a structured task understanding, create a realistic, ordered step-by-step browser execution plan.

Rules:
- Keep the plan concise: 2 to 6 logical steps.
- If no specific website URL is given, start with a search engine step (e.g., DuckDuckGo) using the provided searchQueries.
- Respect user constraints like maxResults in the extraction/summary steps.
- Set requiresApproval to true ONLY for sensitive actions (login, form submission, payments, account changes). For read-only browsing and search, set requiresApproval to false.
- Do not pretend the steps have already been executed.
- Return JSON matching the requested schema only.
`.trim();

/**
 * Generates a validated, ordered execution plan from a structured task understanding.
 * @param {{
 *   instruction: string,
 *   preferences?: Record<string, unknown>,
 *   structured: Record<string, unknown>
 * }} understanding
 */
export async function createTaskPlan(understanding) {
  const prompt = `
Original Instruction: "${understanding.instruction}"
User Preferences: ${JSON.stringify(understanding.preferences ?? {})}
Task Understanding: ${JSON.stringify(understanding.structured, null, 2)}

Generate an ordered browser execution plan for this task.
`.trim();

  const result = await generateStructuredJson(prompt, TaskPlanSchema, {
    systemInstruction: TASK_PLANNER_SYSTEM_PROMPT,
  });

  return {
    model: result.model,
    plan: result.data,
  };
}