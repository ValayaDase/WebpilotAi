import { GoogleGenAI, createPartFromFunctionResponse } from "@google/genai";
import { z } from "zod";
import { withRetry } from "./recoveryService.js";

const DEFAULT_MODEL = "gemini-2.5-flash";

/**
 * Wraps Gemini generateContent with transient retry & clean rate-limit errors.
 */
function callGenerateContent(ai, requestPayload) {
  return withRetry(() => ai.models.generateContent(requestPayload), {
    maxRetries: 2,
    baseDelayMs: 1000,
  });
}

/**
 * Lazily creates the Gemini client using GEMINI_API_KEY from environment variables.
 */
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const error = new Error(
      "GEMINI_API_KEY is not configured in backend/.env."
    );
    error.status = 500;
    throw error;
  }

  return new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
}

/**
 * Sends a text prompt to Gemini and returns the model's text response.
 * @param {string} prompt
 * @param {{ model?: string, systemInstruction?: string }} [options]
 * @returns {Promise<{ text: string, model: string }>}
 */
export async function generateText(prompt, options = {}) {
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    const error = new Error("Prompt must be a non-empty string.");
    error.status = 400;
    throw error;
  }

  const ai = getGeminiClient();
  const model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const response = await callGenerateContent(ai, {
    model,
    contents: prompt.trim(),
    ...(options.systemInstruction
      ? {
          config: {
            systemInstruction: options.systemInstruction,
          },
        }
      : {}),
  });

  return {
    text: response.text ?? "",
    model,
  };
}

/**
 * Sends a prompt to Gemini expecting JSON output matching a Zod schema,
 * then parses and validates the response with Zod.
 * @template T
 * @param {string} prompt
 * @param {z.ZodType<T>} schema
 * @param {{ model?: string, systemInstruction?: string }} [options]
 * @returns {Promise<{ data: T, model: string }>}
 */
export async function generateStructuredJson(prompt, schema, options = {}) {
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    const error = new Error("Prompt must be a non-empty string.");
    error.status = 400;
    throw error;
  }

  const ai = getGeminiClient();
  const model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const response = await callGenerateContent(ai, {
    model,
    contents: prompt.trim(),
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(schema),
      ...(options.systemInstruction
        ? { systemInstruction: options.systemInstruction }
        : {}),
    },
  });

  const rawText = response.text?.trim() ?? "";

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const error = new Error("Gemini returned invalid JSON.");
    error.status = 502;
    throw error;
  }

  const validation = schema.safeParse(parsed);
  if (!validation.success) {
    const error = new Error(
      `Gemini output failed schema validation: ${validation.error.message}`
    );
    error.status = 502;
    throw error;
  }

  return {
    data: validation.data,
    model,
  };
}

/**
 * Runs a multi-turn Gemini conversation with Function Calling (Tool Calling).
 * Loops until Gemini stops requesting tools or maxIterations is reached.
 *
 * @param {string} prompt
 * @param {{
 *   model?: string,
 *   systemInstruction?: string,
 *   functionDeclarations: Array<Record<string, unknown>>,
 *   executeTool: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>,
 *   maxIterations?: number
 * }} options
 */
export async function runWithTools(prompt, options) {
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    const error = new Error("Prompt must be a non-empty string.");
    error.status = 400;
    throw error;
  }

  const ai = getGeminiClient();
  const model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const maxIterations = options.maxIterations ?? 5;

  const contents = [
    {
      role: "user",
      parts: [{ text: prompt.trim() }],
    },
  ];

  const toolTrace = [];

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const response = await callGenerateContent(ai, {
      model,
      contents,
      config: {
        tools: [{ functionDeclarations: options.functionDeclarations }],
        ...(options.systemInstruction
          ? { systemInstruction: options.systemInstruction }
          : {}),
      },
    });

    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      return {
        model,
        iterations: iteration,
        toolTrace,
        finalAnswer: (response.text ?? "").trim(),
      };
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts = [];

    for (const call of functionCalls) {
      const toolName = call.name ?? "";
      const toolArgs = call.args ?? {};

      let toolOutput;
      try {
        toolOutput = await options.executeTool(toolName, toolArgs);
      } catch (err) {
        toolOutput = {
          error: err instanceof Error ? err.message : "Tool execution failed.",
        };
      }

      toolTrace.push({
        iteration,
        tool: toolName,
        args: toolArgs,
        output: toolOutput,
      });

      responseParts.push(
        createPartFromFunctionResponse(call.id ?? "", toolName, toolOutput)
      );
    }

    contents.push({
      role: "user",
      parts: responseParts,
    });
  }

  return {
    model,
    iterations: maxIterations,
    toolTrace,
    finalAnswer: "Stopped after reaching maximum tool iterations.",
  };
}