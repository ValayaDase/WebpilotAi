import { generateStructuredJson } from "./geminiService.js";
import { VoiceInterpretationSchema } from "../schemas/taskSchemas.js";

const MAX_AUDIO_BASE64_BYTES = 4 * 1024 * 1024;
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/aac",
]);

const VOICE_INTERPRET_SYSTEM_PROMPT = `
You are the Multilingual Voice Understanding module for WebPilot AI.
Your job is to transcribe (if audio is given), detect the spoken language, preserve the exact original spoken meaning, and produce a faithful English instruction for downstream browser planning.

Supported languages:
- Marathi (including Marathi-English code-mixed speech)
- Hindi (including Hindi-English code-mixed speech)
- English

Rules:
- Preserve exact product names, model numbers, job/role titles, quantities, budgets, cities/locations, website names, and safety rules (such as "do not purchase", "ask before submit").
- Output originalTranscription in the natural spoken language (Devanagari/Latin or exact code-mixed words spoken by the user). If transcript text was already supplied cleanly, keep originalTranscription faithful to it.
- Output englishInstruction as clear, unambiguous English conveying the complete task goal and every constraint.
- Never drop numbers, limits, prices, or approval restrictions during translation.
- Detect language accurately among: "Marathi", "Hindi", "English", "Marathi-English", "Hindi-English", "Other".
- Return JSON matching the schema only.
`.trim();

function normalizeAudioMimeType(rawMime = "") {
  const base = String(rawMime || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (ALLOWED_AUDIO_MIME_TYPES.has(base)) {
    return base;
  }
  return "audio/webm";
}

/**
 * Transcribes (if audio is provided), detects spoken language (Marathi/Hindi/English/mixed),
 * and produces both the editable original transcription and clear English internal task text.
 *
 * @param {{
 *   transcript?: string,
 *   audioBase64?: string,
 *   mimeType?: string,
 *   languageHint?: string,
 *   signal?: AbortSignal
 * }} input
 */
export async function interpretVoiceInput(input = {}) {
  const rawTranscript =
    typeof input.transcript === "string" ? input.transcript.trim() : "";
  const rawAudio =
    typeof input.audioBase64 === "string" ? input.audioBase64.trim() : "";
  const languageHint =
    typeof input.languageHint === "string" ? input.languageHint.trim() : "";

  if (!rawTranscript && !rawAudio) {
    const err = new Error(
      "Either a voice transcript or recorded audio must be provided."
    );
    err.status = 400;
    throw err;
  }

  let promptContents;
  if (rawAudio) {
    const cleanedBase64 = rawAudio.replace(/^data:[^;]+;base64,/i, "");
    const approxBytes = Math.floor((cleanedBase64.length * 3) / 4);
    if (approxBytes === 0 || approxBytes > MAX_AUDIO_BASE64_BYTES) {
      const err = new Error(
        "Recorded audio must be non-empty and smaller than 4 MB."
      );
      err.status = 400;
      throw err;
    }

    const mimeType = normalizeAudioMimeType(input.mimeType);
    promptContents = [
      {
        text: [
          "Transcribe this spoken browser-automation instruction accurately.",
          "Detect whether the speaker used Marathi, Hindi, English, or mixed Marathi-English / Hindi-English.",
          rawTranscript
            ? `Live speech recognition draft (for reference only, verify against audio): "${rawTranscript}"`
            : "",
          languageHint && languageHint !== "auto"
            ? `User language selector hint: ${languageHint}`
            : "",
          "Return originalTranscription, detectedLanguage, englishInstruction, and preservedConstraints.",
        ]
          .filter(Boolean)
          .join("\n"),
      },
      {
        inlineData: {
          data: cleanedBase64,
          mimeType,
        },
      },
    ];
  } else {
    promptContents = [
      "Analyze this spoken instruction transcript.",
      languageHint && languageHint !== "auto"
        ? `User language selector hint: ${languageHint}`
        : "",
      `Transcript: "${rawTranscript}"`,
      "Preserve the original text/meaning cleanly in originalTranscription, detect detectedLanguage (Marathi, Hindi, English, Marathi-English, Hindi-English, Other), translate accurately into englishInstruction, and list preservedConstraints.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const { data, model } = await generateStructuredJson(
    promptContents,
    VoiceInterpretationSchema,
    {
      systemInstruction: VOICE_INTERPRET_SYSTEM_PROMPT,
      ...(input.signal ? { signal: input.signal } : {}),
    }
  );

  return {
    model,
    ...data,
  };
}
