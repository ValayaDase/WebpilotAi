export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

export function sanitizeSpeechText(raw: string, maxChars = 200): string {
  if (typeof raw !== "string") return "";

  let cleaned = raw
    // Replace full URLs with plain phrase so long query numbers are never read aloud
    .replace(/https?:\/\/[^\s)]+/gi, "the link")
    // Strip UUIDs, task_xxx / job_xxx IDs, and bracketed target refs
    .replace(/\b(?:task|job|usr|doc)_[a-zA-Z0-9_-]+\b/gi, "")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      ""
    )
    .replace(/\[[^\]]*(?:ref|box)=[^\]]*\]/gi, "")
    // Strip cycle prefixes like "Cycle 4:"
    .replace(/\bCycle\s+\d+\s*:?\s*/gi, "")
    // Strip long numeric tokens (6+ digits like product IDs/timestamps)
    .replace(/\b\d{6,}\b/g, "")
    // Strip markdown noise
    .replace(/[*_`#|<>~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length > maxChars) {
    const slice = cleaned.slice(0, maxChars);
    const lastSpace = slice.lastIndexOf(" ");
    cleaned = `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim()}.`;
  }

  return cleaned;
}

export function speakText(
  text: string,
  options?: { interrupt?: boolean; rate?: number; maxChars?: number }
): void {
  if (!isSpeechSupported()) return;
  const cleaned = sanitizeSpeechText(text, options?.maxChars ?? 200);
  if (!cleaned) return;

  // Interrupt older queued speech by default so narration never gets stuck in a long queue
  if (options?.interrupt !== false) {
    window.speechSynthesis.cancel();
  }

  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.rate = options?.rate ?? 1.05;
  utterance.pitch = 1;
  utterance.lang = "en-IN";
  window.speechSynthesis.speak(utterance);
}
