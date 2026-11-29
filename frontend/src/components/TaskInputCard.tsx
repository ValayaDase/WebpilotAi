"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  UserRound,
} from "lucide-react";
import { interpretVoiceInput } from "@/lib/api";
import type {
  CreateTaskPayload,
  UserProfileConfig,
  VoiceInputMetadata,
} from "@/types/task";

const EXAMPLE_SUGGESTIONS = [
  "Find 10 relevant MERN/React internships across multiple websites, compare them with direct links, fill an application after my approval, and pause before submitting.",
  "Compare flagship 5G smartphone variants across multiple shopping websites, calculate price differences, rank the best value options, and provide exact product links. Do not purchase.",
  "Compare the top online full-stack web development courses by syllabus, duration, rating, fee, and direct links.",
  "Find budget-friendly hotels in Goa for next weekend across multiple booking sites and compare prices, ratings, and amenities.",
];

type VoiceStatus =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "interpreting"
  | "ready"
  | "error";

type VoiceLangHint = "auto" | "mr-IN" | "hi-IN" | "en-IN";

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0?: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

interface TaskInputCardProps {
  onSubmitTask: (payload: CreateTaskPayload) => Promise<void>;
}

interface FeedbackState {
  type: "success" | "error";
  message: string;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Failed to read recorded audio."));
    reader.readAsDataURL(blob);
  });
}

function formatVoiceError(err: unknown): string {
  const errName =
    typeof err === "object" && err !== null && "name" in err
      ? String((err as { name?: unknown }).name)
      : "";
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "error" in err
      ? String((err as { error?: unknown }).error)
      : String(err ?? "");

  if (
    errName === "NotAllowedError" ||
    errName === "PermissionDeniedError" ||
    msg === "not-allowed" ||
    msg === "service-not-allowed"
  ) {
    return "Microphone permission denied. Please allow microphone access in your browser and try again.";
  }
  if (
    errName === "NotFoundError" ||
    errName === "DevicesNotFoundError" ||
    msg === "audio-capture"
  ) {
    return "No working microphone device was detected.";
  }
  if (msg === "no-speech") {
    return "No speech detected. Speak clearly after clicking the microphone.";
  }
  return msg || "Voice input encountered an error.";
}

export function TaskInputCard({ onSubmitTask }: TaskInputCardProps) {
  const [instruction, setInstruction] = useState("");
  const [maxResults, setMaxResults] = useState<number>(10);
  const [showTestAccount, setShowTestAccount] = useState(false);
  const [testUsername, setTestUsername] = useState("");
  const [testPassword, setTestPassword] = useState("");
  const [showUserProfile, setShowUserProfile] = useState(false);
  const [profileFullName, setProfileFullName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileLocation, setProfileLocation] = useState("");
  const [profileResumeUrl, setProfileResumeUrl] = useState("");
  const [profileSummary, setProfileSummary] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Multilingual Voice Input state
  const [voiceLangHint, setVoiceLangHint] = useState<VoiceLangHint>("auto");
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("idle");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceMeta, setVoiceMeta] = useState<VoiceInputMetadata | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const transcriptAccRef = useRef<string>("");
  const isListeningRef = useRef<boolean>(false);

  const cleanupMediaTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    recognitionRef.current = null;
    isListeningRef.current = false;
  }, []);

  const finalizeVoiceCapture = useCallback(
    async (audioBlob: Blob | null, capturedTranscript: string, hint: VoiceLangHint) => {
      const cleanedTranscript = capturedTranscript.trim();
      const hasAudio = Boolean(audioBlob && audioBlob.size > 512);

      if (!cleanedTranscript && !hasAudio) {
        setVoiceStatus("error");
        setVoiceError("No clear speech was captured. Please try speaking again.");
        return;
      }

      setVoiceStatus("interpreting");
      setVoiceError(null);

      try {
        const audioBase64 =
          hasAudio && audioBlob ? await blobToBase64(audioBlob) : undefined;
        const response = await interpretVoiceInput({
          ...(cleanedTranscript ? { transcript: cleanedTranscript } : {}),
          ...(audioBase64 ? { audioBase64, mimeType: audioBlob?.type || "audio/webm" } : {}),
          languageHint:
            hint === "mr-IN"
              ? "Marathi"
              : hint === "hi-IN"
              ? "Hindi"
              : hint === "en-IN"
              ? "English"
              : "auto",
        });

        const interp = response.interpretation;
        // Put recognized original transcription cleanly into the editable textarea (NEVER auto-submit!)
        setInstruction(interp.originalTranscription);
        setVoiceMeta({
          detectedLanguage: interp.detectedLanguage,
          originalTranscription: interp.originalTranscription,
          englishInstruction: interp.englishInstruction,
          preservedConstraints: interp.preservedConstraints,
        });
        setInterimTranscript("");
        setVoiceStatus("ready");
        setFeedback(null);
        textareaRef.current?.focus();
      } catch (err) {
        if (cleanedTranscript) {
          // Even if backend translation fails temporarily, keep recognized transcription editable!
          setInstruction(cleanedTranscript);
        }
        setVoiceStatus("error");
        setVoiceError(formatVoiceError(err));
      }
    },
    []
  );

  const stopVoiceCapture = useCallback(() => {
    if (!isListeningRef.current) return;
    isListeningRef.current = false;

    const recog = recognitionRef.current;
    if (recog) {
      try {
        recog.stop();
      } catch {
        // ignore stop errors
      }
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
        return;
      } catch {
        // fall through
      }
    }

    const captured = transcriptAccRef.current;
    cleanupMediaTracks();
    void finalizeVoiceCapture(null, captured, voiceLangHint);
  }, [cleanupMediaTracks, finalizeVoiceCapture, voiceLangHint]);

  const startVoiceCapture = useCallback(async () => {
    if (isListeningRef.current || voiceStatus === "interpreting") return;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceStatus("error");
        setVoiceError(
          "Voice input is not supported in this browser. Type your instruction in Marathi, Hindi, or English instead."
        );
        return;
      }
    }

    setVoiceError(null);
    setInterimTranscript("");
    transcriptAccRef.current = "";
    audioChunksRef.current = [];
    setVoiceStatus("requesting_permission");

    let stream: MediaStream | null = null;
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
      }
    } catch (permErr) {
      cleanupMediaTracks();
      setVoiceStatus("error");
      setVoiceError(formatVoiceError(permErr));
      return;
    }

    isListeningRef.current = true;
    setVoiceStatus("listening");

    // Start MediaRecorder so Marathi/Hindi/code-mixed audio can also be transcribed natively by Gemini
    if (stream && typeof MediaRecorder !== "undefined") {
      try {
        const mimeOptions = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg"];
        const chosenMime = mimeOptions.find((m) =>
          MediaRecorder.isTypeSupported(m)
        );
        const recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (evt) => {
          if (evt.data && evt.data.size > 0) {
            audioChunksRef.current.push(evt.data);
          }
        };
        recorder.onstop = () => {
          const blob =
            audioChunksRef.current.length > 0
              ? new Blob(audioChunksRef.current, {
                  type: recorder.mimeType || "audio/webm",
                })
              : null;
          const captured = transcriptAccRef.current;
          cleanupMediaTracks();
          void finalizeVoiceCapture(blob, captured, voiceLangHint);
        };
        mediaRecorderRef.current = recorder;
        recorder.start(250);
      } catch {
        mediaRecorderRef.current = null;
      }
    }

    // Start live Web Speech API when available for immediate real-time interim captions
    const SpeechRecCtor = getSpeechRecognitionCtor();
    if (SpeechRecCtor) {
      try {
        const recognition = new SpeechRecCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = voiceLangHint === "auto" ? "en-IN" : voiceLangHint;

        recognition.onresult = (event) => {
          let finalStr = "";
          let interimStr = "";
          for (let i = 0; i < event.results.length; i += 1) {
            const res = event.results[i];
            const piece = res?.[0]?.transcript ?? "";
            if (res.isFinal) {
              finalStr += `${piece} `;
            } else {
              interimStr += piece;
            }
          }
          const combined = `${finalStr}${interimStr}`.trim();
          transcriptAccRef.current = combined;
          setInterimTranscript(combined);
        };

        recognition.onerror = (evt) => {
          // If MediaRecorder is running cleanly alongside SpeechRecognition, don't fail capture on speech minor network hints
          if (
            (evt.error === "not-allowed" || evt.error === "audio-capture") &&
            !mediaRecorderRef.current
          ) {
            cleanupMediaTracks();
            setVoiceStatus("error");
            setVoiceError(formatVoiceError(evt));
          }
        };

        recognition.onend = () => {
          if (isListeningRef.current && !mediaRecorderRef.current) {
            const captured = transcriptAccRef.current;
            cleanupMediaTracks();
            void finalizeVoiceCapture(null, captured, voiceLangHint);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        // Fallback gracefully to MediaRecorder-only transcription via Gemini
      }
    }
  }, [cleanupMediaTracks, finalizeVoiceCapture, voiceLangHint, voiceStatus]);

  const toggleVoiceCapture = useCallback(() => {
    if (isListeningRef.current) {
      stopVoiceCapture();
    } else {
      void startVoiceCapture();
    }
  }, [startVoiceCapture, stopVoiceCapture]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "v") {
        event.preventDefault();
        toggleVoiceCapture();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [toggleVoiceCapture]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.onstop = null;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMediaTracks();
    };
  }, [cleanupMediaTracks]);

  const handleSuggestionClick = (suggestion: string) => {
    setInstruction(suggestion);
    setVoiceMeta(null);
    setFeedback(null);
    textareaRef.current?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = instruction.trim();

    if (!trimmed) {
      setFeedback({
        type: "error",
        message: "Please enter an instruction before submitting a task.",
      });
      textareaRef.current?.focus();
      return;
    }

    if (isListeningRef.current) {
      stopVoiceCapture();
    }

    setIsSubmitting(true);
    setFeedback(null);

    try {
      // Re-interpret edited text automatically if user modified a voice transcription before clicking Submit
      let effectiveVoiceMeta = voiceMeta;
      if (
        voiceMeta &&
        trimmed !== voiceMeta.originalTranscription.trim()
      ) {
        try {
          const refreshed = await interpretVoiceInput({
            transcript: trimmed,
            languageHint: voiceMeta.detectedLanguage,
          });
          effectiveVoiceMeta = {
            detectedLanguage: refreshed.interpretation.detectedLanguage,
            originalTranscription: trimmed,
            englishInstruction: refreshed.interpretation.englishInstruction,
            preservedConstraints: refreshed.interpretation.preservedConstraints,
          };
        } catch {
          effectiveVoiceMeta = null;
        }
      }

      const hasAccount =
        testUsername.trim().length > 0 || testPassword.length > 0;

      const userProfile: UserProfileConfig = {};
      if (profileFullName.trim()) userProfile.fullName = profileFullName.trim();
      if (profileEmail.trim()) userProfile.email = profileEmail.trim();
      if (profilePhone.trim()) userProfile.phone = profilePhone.trim();
      if (profileLocation.trim()) userProfile.location = profileLocation.trim();
      if (profileResumeUrl.trim())
        userProfile.portfolioOrResumeUrl = profileResumeUrl.trim();
      if (profileSummary.trim())
        userProfile.experienceSummary = profileSummary.trim();

      await onSubmitTask({
        instruction: trimmed,
        preferences: {
          maxResults,
          ...(Object.keys(userProfile).length > 0 ? { userProfile } : {}),
          ...(effectiveVoiceMeta
            ? {
                voiceInput: effectiveVoiceMeta,
                englishInstruction: effectiveVoiceMeta.englishInstruction,
              }
            : {}),
          ...(hasAccount
            ? {
                allowTestAccountLogin: true,
                testAccount: {
                  username: testUsername.trim(),
                  password: testPassword,
                },
              }
            : {}),
        },
      });
      setInstruction("");
      setVoiceMeta(null);
      setVoiceStatus("idle");
      setVoiceError(null);
      setTestUsername("");
      setTestPassword("");
      setShowTestAccount(false);
      setFeedback({
        type: "success",
        message:
          "Task submitted as pending. Click Plan or Run Browser in Recent Tasks to start the agent.",
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to submit task. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-label="New task instruction"
      className="rounded-2xl border border-[#E8DED3] bg-white p-5 shadow-sm sm:p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#967354]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>New Instruction</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Voice Language Selector & Mic Button (Ctrl+Shift+V) */}
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-[#E8DED3] bg-[#FAF8F5]">
              <select
                aria-label="Voice language"
                value={voiceLangHint}
                onChange={(e) =>
                  setVoiceLangHint(e.target.value as VoiceLangHint)
                }
                disabled={
                  isSubmitting ||
                  voiceStatus === "listening" ||
                  voiceStatus === "interpreting"
                }
                className="border-r border-[#E8DED3] bg-transparent px-2 py-1 text-[11px] font-medium text-[#493629] outline-none"
                title="Voice input language (Marathi, Hindi, English, or Auto)"
              >
                <option value="auto">Auto (MR/HI/EN)</option>
                <option value="mr-IN">Marathi</option>
                <option value="hi-IN">Hindi</option>
                <option value="en-IN">English</option>
              </select>

              <button
                type="button"
                onClick={toggleVoiceCapture}
                disabled={
                  isSubmitting ||
                  voiceStatus === "requesting_permission" ||
                  voiceStatus === "interpreting"
                }
                aria-label={
                  voiceStatus === "listening"
                    ? "Stop voice recording"
                    : "Start voice input (Ctrl+Shift+V)"
                }
                title="Voice Input — Marathi / Hindi / English (Ctrl+Shift+V)"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                  voiceStatus === "listening"
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "text-[#493629] hover:bg-[#F1EBE4]"
                }`}
              >
                {voiceStatus === "listening" ? (
                  <>
                    <MicOff className="h-3.5 w-3.5 animate-pulse" />
                    <span>Stop Mic</span>
                  </>
                ) : voiceStatus === "interpreting" ||
                  voiceStatus === "requesting_permission" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>
                      {voiceStatus === "requesting_permission"
                        ? "Allow Mic..."
                        : "Translating..."}
                    </span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-[#967354]" />
                    <span>Voice</span>
                    <kbd className="hidden rounded border border-[#E8DED3] bg-white px-1 py-0.2 font-mono text-[10px] text-[#81746A] sm:inline">
                      Ctrl+Shift+V
                    </kbd>
                  </>
                )}
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#81746A]">
              <span>Max results</span>
              <select
                value={maxResults}
                onChange={(e) => setMaxResults(Number(e.target.value))}
                disabled={isSubmitting}
                className="rounded-lg border border-[#E8DED3] bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-[#30251F] outline-none transition-colors focus:border-[#967354]"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </label>
          </div>
        </div>

        <textarea
          ref={textareaRef}
          rows={4}
          value={instruction}
          onChange={(e) => {
            setInstruction(e.target.value);
            if (feedback?.type === "error") {
              setFeedback(null);
            }
          }}
          disabled={isSubmitting}
          placeholder="What would you like WebPilot to do? (Type or press Ctrl+Shift+V to speak in Marathi, Hindi, or English)"
          className="w-full resize-y rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-4 py-3.5 text-sm leading-relaxed text-[#30251F] placeholder:text-[#81746A] outline-none transition-colors focus:border-[#967354] focus:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:text-base"
        />

        {/* Voice Status / Live Transcription / Language Detection Banner */}
        {(voiceStatus === "listening" ||
          voiceStatus === "interpreting" ||
          voiceStatus === "requesting_permission") && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950"
          >
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-red-600 animate-ping" />
              <span className="font-medium">
                {voiceStatus === "requesting_permission"
                  ? "Requesting microphone access..."
                  : voiceStatus === "interpreting"
                  ? "Transcribing speech & converting meaning for agent planning..."
                  : "Listening... Speak naturally in Marathi, Hindi, or English. Press Ctrl+Shift+V or Stop Mic when finished."}
              </span>
            </div>
            {interimTranscript && (
              <span className="w-full truncate font-mono text-[11px] text-[#493629]">
                &ldquo;{interimTranscript}&rdquo;
              </span>
            )}
          </div>
        )}

        {voiceMeta && voiceStatus === "ready" && (
          <div className="rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-3.5 py-2.5 text-xs text-[#30251F]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#493629]">
                <Languages className="h-3.5 w-3.5 text-[#967354]" />
                <span>
                  Detected: <strong>{voiceMeta.detectedLanguage}</strong>
                </span>
              </span>
              <span className="text-[11px] text-[#81746A]">
                Review/edit above, then click Submit Task
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#81746A]">
              Internal English intent:{" "}
              <span className="font-medium text-[#30251F]">
                {voiceMeta.englishInstruction}
              </span>
            </p>
          </div>
        )}

        {voiceError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs text-red-900"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            <span>{voiceError}</span>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                : "border-red-200 bg-red-50/70 text-red-900"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="space-y-3 border-t border-[#E8DED3] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTestAccount((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8DED3] bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-[#493629] transition-colors hover:border-[#C4A484] hover:bg-[#F1EBE4]"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#967354]" />
                <span>
                  {showTestAccount
                    ? "Hide Test Account"
                    : "Optional: Add Test Account Credentials"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowUserProfile((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8DED3] bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-[#493629] transition-colors hover:border-[#C4A484] hover:bg-[#F1EBE4]"
              >
                <UserRound className="h-3.5 w-3.5 text-[#967354]" />
                <span>
                  {showUserProfile
                    ? "Hide Form Profile"
                    : "Optional: Applicant / Form Profile"}
                </span>
              </button>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || voiceStatus === "interpreting"}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#493629] px-5 py-2.5 text-sm font-medium text-[#FAF8F5] shadow-xs transition-colors hover:bg-[#2B211B] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Submit Task</span>
                </>
              )}
            </button>
          </div>

          {showTestAccount && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E8DED3] bg-[#FAF8F5] p-3.5 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#493629]">
                  Test Account Username / Email
                </span>
                <input
                  type="text"
                  value={testUsername}
                  onChange={(e) => setTestUsername(e.target.value)}
                  placeholder="buyer-test@example.com"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#493629]">
                  Test Account Password (masked in logs)
                </span>
                <input
                  type="password"
                  value={testPassword}
                  onChange={(e) => setTestPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
            </div>
          )}

          {showUserProfile && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E8DED3] bg-[#FAF8F5] p-3.5 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#493629]">Full Name</span>
                <input
                  type="text"
                  value={profileFullName}
                  onChange={(e) => setProfileFullName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#493629]">Email</span>
                <input
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  placeholder="e.g. aarav@example.com"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#493629]">Phone</span>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="e.g. +91-98XXXXXXXX"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#493629]">Location</span>
                <input
                  type="text"
                  value={profileLocation}
                  onChange={(e) => setProfileLocation(e.target.value)}
                  placeholder="e.g. Pune / Mumbai / Remote"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-[#493629]">
                  Portfolio / LinkedIn / Resume URL
                </span>
                <input
                  type="url"
                  value={profileResumeUrl}
                  onChange={(e) => setProfileResumeUrl(e.target.value)}
                  placeholder="https://github.com/username or portfolio link"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-[#493629]">
                  Skills / Experience / Cover Note
                </span>
                <textarea
                  rows={2}
                  value={profileSummary}
                  onChange={(e) => setProfileSummary(e.target.value)}
                  placeholder="Key skills, availability, graduation year, or note for forms"
                  className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
                />
              </label>
            </div>
          )}
        </div>
      </form>

      {/* Example Suggestions */}
      <div className="mt-5 border-t border-[#E8DED3] pt-4">
        <p className="mb-2.5 text-xs font-medium text-[#81746A]">
          Example task suggestions
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {EXAMPLE_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => handleSuggestionClick(suggestion)}
              className="group flex items-center justify-between gap-2 rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-3.5 py-2.5 text-left text-xs text-[#30251F] transition-colors hover:border-[#C4A484] hover:bg-[#F1EBE4]"
            >
              <span className="line-clamp-1">{suggestion}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#967354] transition-colors group-hover:text-[#493629]" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

