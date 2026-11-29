import { GoogleGenAI, createPartFromFunctionResponse } from "@google/genai";
import { z } from "zod";
import { withRetry } from "./recoveryService.js";

const DEFAULT_MODEL = "gemini-3.1-flash-lite-preview";
const FALLBACK_MODELS = [
  "gemini-3.1-flash-lite-preview",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-4-hydrogen",
];
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const NOT_FOUND_COOLDOWN_MS = 3_600_000;
const modelCooldownUntil = new Map();

function getOrderedCandidateModels(preferredModel) {
  const unique = [...new Set([preferredModel, ...FALLBACK_MODELS].filter(Boolean))];
  const now = Date.now();
  const ready = unique.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  return ready.length > 0 ? ready : unique;
}

function shouldFallbackModel(error) {
  const status = Number(error?.status);
  const message = String(error?.message ?? "");
  return (
    status === 429 ||
    error?.category === "RATE_LIMIT" ||
    status === 404 ||
    /NOT_FOUND|no longer available/i.test(message)
  );
}

/**
 * Calls Gemini generateContent with transient retry and automatic model fallback
 * on rate-limit (429) or unavailable-model (404) errors.
 */
async function callGenerateContentWithFallback(
  ai,
  preferredModel,
  buildRequest,
  signal
) {
  const candidates = getOrderedCandidateModels(preferredModel);
  let lastError;

  for (let i = 0; i < candidates.length; i += 1) {
    if (signal?.aborted) {
      const abortErr = new Error("Operation aborted.");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    const model = candidates[i];
    try {
      const response = await withRetry(
        () => ai.models.generateContent(buildRequest(model)),
        {
          maxRetries: 1,
          baseDelayMs: 1000,
          signal,
        }
      );
      return { response, model };
    } catch (error) {
      lastError = error;
      if (signal?.aborted || error?.name === "AbortError") {
        throw error;
      }
      if (!shouldFallbackModel(error) || i === candidates.length - 1) {
        throw error;
      }

      const cooldownMs =
        Number(error?.status) === 404
          ? NOT_FOUND_COOLDOWN_MS
          : RATE_LIMIT_COOLDOWN_MS;
      modelCooldownUntil.set(model, Date.now() + cooldownMs);
      console.warn(
        `[Gemini] Model "${model}" unavailable/rate-limited (${error.status}). Falling back to "${candidates[i + 1]}".`
      );
    }
  }

  throw lastError;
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
  const preferredModel =
    options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const { response, model } = await callGenerateContentWithFallback(
    ai,
    preferredModel,
    (candidateModel) => ({
      model: candidateModel,
      contents: prompt.trim(),
      ...(options.systemInstruction || options.signal
        ? {
            config: {
              ...(options.systemInstruction
                ? { systemInstruction: options.systemInstruction }
                : {}),
              ...(options.signal ? { abortSignal: options.signal } : {}),
            },
          }
        : {}),
    }),
    options.signal
  );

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
  const isStringPrompt = typeof prompt === "string" && prompt.trim().length > 0;
  const isPartsPrompt = Array.isArray(prompt) && prompt.length > 0;

  if (!isStringPrompt && !isPartsPrompt) {
    const error = new Error("Prompt must be a non-empty string or parts array.");
    error.status = 400;
    throw error;
  }

  const ai = getGeminiClient();
  const preferredModel =
    options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const responseJsonSchema = z.toJSONSchema(schema);
  const requestContents = isStringPrompt ? prompt.trim() : prompt;

  const { response, model } = await callGenerateContentWithFallback(
    ai,
    preferredModel,
    (candidateModel) => ({
      model: candidateModel,
      contents: requestContents,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema,
        ...(options.systemInstruction
          ? { systemInstruction: options.systemInstruction }
          : {}),
        ...(options.signal ? { abortSignal: options.signal } : {}),
      },
    }),
    options.signal
  );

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
  const preferredModel =
    options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const maxIterations = options.maxIterations ?? 5;

  const contents = [
    {
      role: "user",
      parts: [{ text: prompt.trim() }],
    },
  ];

  const toolTrace = [];
  let activeModel = preferredModel;

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const { response, model } = await callGenerateContentWithFallback(
      ai,
      activeModel,
      (candidateModel) => ({
        model: candidateModel,
        contents,
        config: {
          tools: [{ functionDeclarations: options.functionDeclarations }],
          ...(options.systemInstruction
            ? { systemInstruction: options.systemInstruction }
            : {}),
        },
      })
    );
    activeModel = model;

    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      return {
        model: activeModel,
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
    model: activeModel,
    iterations: maxIterations,
    toolTrace,
    finalAnswer: "Stopped after reaching maximum tool iterations.",
  };
}