import { generateStructuredJson } from "./geminiService.js";
import { ExtractedDataSchema } from "../schemas/taskSchemas.js";

const EXTRACTOR_SYSTEM_PROMPT = `
You are the Data Extraction and Validation module of WebPilot AI.
Given observed webpage snapshots and a user instruction, extract accurate, structured items.

Rules:
- Extract ONLY information explicitly present in the provided observations or summary.
- Never fabricate companies, URLs, prices, or descriptions.
- Respect maxResults if specified in user preferences.
- If a sourceUrl is not clearly present in the observed text, set sourceUrl to null.
- Return JSON matching the requested schema only.
`.trim();

function sanitizeHttpUrl(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/**
 * Normalizes and validates extracted data against ExtractedDataSchema
 * while enforcing user constraints like maxResults.
 */
export function validateExtractedData(rawPayload, preferences = {}) {
  const parsed = ExtractedDataSchema.parse(rawPayload);

  const maxResults =
    typeof preferences.maxResults === "number" && preferences.maxResults > 0
      ? Math.floor(preferences.maxResults)
      : null;

  const normalizedItems = (
    maxResults ? parsed.items.slice(0, maxResults) : parsed.items
  ).map((item) => ({
    ...item,
    title: item.title.trim(),
    subtitle: item.subtitle?.trim() || null,
    locationOrContext: item.locationOrContext?.trim() || null,
    details: item.details.trim(),
    sourceUrl: sanitizeHttpUrl(item.sourceUrl),
  }));

  return ExtractedDataSchema.parse({
    summary: parsed.summary.trim(),
    items: normalizedItems,
    totalFound: normalizedItems.length,
    confidenceNote: parsed.confidenceNote.trim(),
  });
}

/**
 * Extracts structured, Zod-validated data from observed webpage content.
 * @param {{
 *   instruction: string,
 *   preferences?: Record<string, unknown>,
 *   observations?: Array<{ pageUrl?: string, pageTitle?: string, snapshotText?: string }>,
 *   rawSummary?: string
 * }} input
 */
export async function extractStructuredData(input) {
  const observations = Array.isArray(input.observations)
    ? input.observations
    : [];

  const formattedObservations = observations
    .map((obs, idx) => {
      return [
        `--- Observation ${idx + 1} ---`,
        `URL: ${obs.pageUrl || "unknown"}`,
        `Title: ${obs.pageTitle || "unknown"}`,
        `Content:\n${(obs.snapshotText || "").slice(0, 25000)}`,
      ].join("\n");
    })
    .join("\n\n");

  const prompt = `
User Instruction: "${input.instruction}"
User Preferences: ${JSON.stringify(input.preferences ?? {})}
Agent Summary: ${input.rawSummary || "N/A"}

Observed Page Data:
${formattedObservations || "No page snapshots provided."}

Extract structured items and validate every field against the schema.
`.trim();

  const { data, model } = await generateStructuredJson(
    prompt,
    ExtractedDataSchema,
    {
      systemInstruction: EXTRACTOR_SYSTEM_PROMPT,
    }
  );

  const validated = validateExtractedData(data, input.preferences ?? {});

  return {
    model,
    extractedData: validated,
  };
}

