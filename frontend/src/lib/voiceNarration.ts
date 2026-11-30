export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

export function speakText(
  text: string,
  options?: { interrupt?: boolean; rate?: number }
): void {
  if (!isSpeechSupported()) return;
  const cleaned = text.trim();
  if (!cleaned) return;

  if (options?.interrupt) {
    window.speechSynthesis.cancel();
  }

  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.rate = options?.rate ?? 1.02;
  utterance.pitch = 1;
  utterance.lang = "en-IN"; // English + Indian accent friendly
  window.speechSynthesis.speak(utterance);
}