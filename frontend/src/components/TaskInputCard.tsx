"use client";

import {
  memo,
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
  Info,
  KeyRound,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { interpretVoiceInput } from "@/lib/api";
import type {
  CreateTaskPayload,
  SavedUserProfile,
  SiteTestAccount,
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
  focusTrigger?: number;
  isAuthenticated?: boolean;
  savedProfile?: SavedUserProfile | null;
  onOpenProfileSettings?: () => void;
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

export const TaskInputCard = memo(function TaskInputCard({
  onSubmitTask,
  focusTrigger = 0,
  isAuthenticated = true,
  savedProfile = null,
  onOpenProfileSettings,
}: TaskInputCardProps) {
  const [instruction, setInstruction] = useState("");
  const [maxResults, setMaxResults] = useState<number>(10);
  const [showTestAccount, setShowTestAccount] = useState(false);
  const [siteAccounts, setSiteAccounts] = useState<SiteTestAccount[]>([
    { site: "", username: "", password: "" },
  ]);
  const [showUserProfile, setShowUserProfile] = useState(false);
  const [profileFullName, setProfileFullName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileAge, setProfileAge] = useState("");
  const [profileLocation, setProfileLocation] = useState("");
  const [profileResumeUrl, setProfileResumeUrl] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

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
  const submitLockRef = useRef<boolean>(false);

  useEffect(() => {
    if (focusTrigger > 0) {
      textareaRef.current?.focus();
    }
  }, [focusTrigger]);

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
    async (
      audioBlob: Blob | null,
      capturedTranscript: string,
      hint: VoiceLangHint
    ) => {
      const cleanedTranscript = capturedTranscript.trim();
      const hasAudio = Boolean(audioBlob && audioBlob.size > 512);

      if (!cleanedTranscript && !hasAudio) {
        setVoiceStatus("error");
        setVoiceError(
          "No clear speech was captured. Please try speaking again."
        );
        return;
      }

      setVoiceStatus("interpreting");
      setVoiceError(null);

      try {
        const audioBase64 =
          hasAudio && audioBlob ? await blobToBase64(audioBlob) : undefined;
        const response = await interpretVoiceInput({
          ...(cleanedTranscript ? { transcript: cleanedTranscript } : {}),
          ...(audioBase64
            ? { audioBase64, mimeType: audioBlob?.type || "audio/webm" }
            : {}),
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

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceStatus("error");
        setVoiceError(
          "Voice input is not supported in this browser. Type your request in Marathi, Hindi, or English instead."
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

    if (stream && typeof MediaRecorder !== "undefined") {
      try {
        const mimeOptions = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/ogg",
        ];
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
        // Fallback gracefully to MediaRecorder-only transcription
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
    if (submitLockRef.current || isSubmitting) {
      return;
    }

    const trimmed = instruction.trim();

    if (!trimmed) {
      setFeedback({
        type: "error",
        message: "Please tell WebPilot what you would like it to do.",
      });
      textareaRef.current?.focus();
      return;
    }

    if (isListeningRef.current) {
      stopVoiceCapture();
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setFeedback(null);

    try {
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
            preservedConstraints:
              refreshed.interpretation.preservedConstraints,
          };
        } catch {
          effectiveVoiceMeta = null;
        }
      }

      const validAccounts = siteAccounts
        .map((acct) => ({
          site: acct.site.trim(),
          username: acct.username.trim(),
          password: acct.password,
        }))
        .filter((acct) => acct.username.length > 0 || acct.password.length > 0);
      const hasAccount = validAccounts.length > 0;

      const userProfile: UserProfileConfig = {};
      if (profileFullName.trim()) userProfile.fullName = profileFullName.trim();
      if (profileEmail.trim()) userProfile.email = profileEmail.trim();
      if (profilePhone.trim()) userProfile.phone = profilePhone.trim();
      if (profileAge.trim()) userProfile.age = profileAge.trim();
      if (profileLocation.trim()) {
        userProfile.location = profileLocation.trim();
        userProfile.address = profileLocation.trim();
      }
      if (profileResumeUrl.trim()) {
        userProfile.professionalLink = profileResumeUrl.trim();
        userProfile.portfolioOrResumeUrl = profileResumeUrl.trim();
      }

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
                  username: validAccounts[0].username,
                  password: validAccounts[0].password,
                },
                testAccounts: validAccounts,
              }
            : {}),
        },
      });
      setInstruction("");
      setVoiceMeta(null);
      setVoiceStatus("idle");
      setVoiceError(null);
      setSiteAccounts([{ site: "", username: "", password: "" }]);
      setShowTestAccount(false);
      setFeedback({
        type: "success",
        message: "Task started! Watch it work in the Live Browser below.",
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not start the task. Please try again.",
      });
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const isListening = voiceStatus === "listening";
  const isInterpreting = voiceStatus === "interpreting";

  const hasSavedBasicDetails = Boolean(
    savedProfile?.fullName?.trim() &&
      (savedProfile?.phone?.trim() ||
        savedProfile?.address?.trim() ||
        savedProfile?.location?.trim())
  );
  const hasInlineBasicDetails = Boolean(
    profileFullName.trim() && (profilePhone.trim() || profileLocation.trim())
  );
  const looksLikeFormOrJobPrompt =
    /\b(apply|application|form|internship|job|register|book|signup|sign\s*up|resume|cv|fill|checkout|order|enroll)\b/i.test(
      instruction
    );
  const showMissingProfileTip =
    isAuthenticated &&
    !hasSavedBasicDetails &&
    !hasInlineBasicDetails &&
    (looksLikeFormOrJobPrompt || instruction.trim().length > 0);

  return (
    <section
      aria-label="Start a new task"
      className="wp-surface wp-animate-enter rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm sm:p-7"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Heading Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#7B492A] to-[#58321C] text-[#FDFBF8] shadow-sm">
              <Sparkles className="h-5 w-5 wp-animate-sparkle" />
            </span>
            <div>
              <h2 className="text-[18px] font-bold text-[#2D1A10]">
                What should WebPilot do for you?
              </h2>
              <p className="text-[12.5px] text-[#7A5C47]">
                Describe your goal in plain English, Hindi, or Marathi — or click
                the mic to speak.
              </p>
            </div>
          </div>

          {/* Voice language selector */}
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="voice-lang-select"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#6B4E3B]"
            >
              <Languages className="h-3.5 w-3.5 text-[#8E5731]" />
              <span>Voice language:</span>
            </label>
            <select
              id="voice-lang-select"
              value={voiceLangHint}
              onChange={(e) => setVoiceLangHint(e.target.value as VoiceLangHint)}
              className="rounded-full border border-[#DEC9B1] bg-[#FDFBF8] px-3 py-1.5 text-[12px] font-semibold text-[#4A2B18] focus:border-[#9E6D43] focus:outline-none cursor-pointer"
            >
              <option value="auto">Auto-detect</option>
              <option value="en-IN">English</option>
              <option value="hi-IN">Hindi</option>
              <option value="mr-IN">Marathi</option>
            </select>
          </div>
        </div>

        {/* Prompt Textarea + Voice Control */}
        <div className="rounded-3xl bg-[#FBF6F0] border border-[#E6D4BF] p-3.5 sm:p-4 focus-within:border-[#9E6D43] focus-within:ring-2 focus-within:ring-[#C88E5B]/25 transition-all">
          <textarea
            ref={textareaRef}
            rows={4}
            disabled={!isAuthenticated}
            value={instruction}
            onChange={(e) => {
              setInstruction(e.target.value);
              if (feedback) setFeedback(null);
            }}
            placeholder={
              isAuthenticated
                ? "Example: Compare laptop prices across 3 stores and add the best one to my cart, then stop before checkout so I can review..."
                : "Sign in above to start asking WebPilot to browse and fill forms..."
            }
            className="w-full resize-y bg-transparent text-[14.5px] leading-relaxed text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-60 focus:outline-none"
          />

          {/* Voice Interim / Interpreted Pill */}
          {(isListening || isInterpreting || interimTranscript) && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-[#F3E5D4] px-3.5 py-2 text-[12.5px] text-[#4A2B18]">
              {isInterpreting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7A4B2A]" />
                  <span>Understanding your voice note...</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-[#C84336] animate-pulse" />
                  <span>
                    {interimTranscript || "Listening... speak clearly."}
                  </span>
                </>
              )}
            </div>
          )}

          {voiceMeta && voiceStatus === "ready" && (
            <div className="mt-2 rounded-2xl bg-[#EAF2E8] border border-[#C1D8BD] px-3.5 py-2 text-[12px] text-[#285A34]">
              <span className="font-semibold">
                Heard ({voiceMeta.detectedLanguage}):
              </span>{" "}
              {voiceMeta.englishInstruction}
            </div>
          )}

          {voiceError && (
            <div className="mt-2 flex items-center gap-2 rounded-2xl bg-[#FBE5E2] border border-[#E8B3AC] px-3.5 py-2 text-[12px] text-[#9A2F26]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{voiceError}</span>
            </div>
          )}

          {/* Bottom Controls Inside Composer */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE0D1] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleVoiceCapture}
                disabled={!isAuthenticated || isInterpreting || isSubmitting}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-semibold transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                  isListening
                    ? "bg-[#C84336] text-[#FDFBF8] shadow-sm"
                    : "bg-[#EFE2D0] text-[#4A2B18] border border-[#DFC9AF] hover:bg-[#E7D4BC]"
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Stop Listening</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-[#7A4B2A]" />
                    <span>Speak Request</span>
                  </>
                )}
              </button>

              <div className="inline-flex items-center gap-2 rounded-full bg-[#F4E9DA] border border-[#E3D0B8] px-3.5 py-1.5 text-[12px] text-[#5B3B25]">
                <label htmlFor="max-results-select" className="font-semibold">
                  Show up to
                </label>
                <select
                  id="max-results-select"
                  disabled={!isAuthenticated}
                  value={maxResults}
                  onChange={(e) => setMaxResults(Number(e.target.value))}
                  className="bg-transparent font-bold text-[#2D1A10] focus:outline-none disabled:opacity-50 cursor-pointer"
                >
                  <option value={5}>5 results</option>
                  <option value={10}>10 results</option>
                  <option value={15}>15 results</option>
                  <option value={20}>20 results</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={!isAuthenticated || isSubmitting || isInterpreting}
              className="wp-btn-brown inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-6 py-2.5 text-[13.5px] font-bold text-[#FDFBF8] shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Starting Browser...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Start Task</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Smart Notification when user enters a form/job prompt without saved basic details */}
        {showMissingProfileTip && (
          <div className="flex flex-col gap-2.5 rounded-3xl border border-[#DFB989] bg-[#FBEBD6] px-4 py-3 text-[12.5px] text-[#7A4414] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8E4A14]" />
              <span>
                <strong>Tip:</strong> Filling your basic details (name, email, phone, address, age, professional link) may help WebPilot fill forms faster without stopping to ask.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenProfileSettings && (
                <button
                  type="button"
                  onClick={onOpenProfileSettings}
                  className="rounded-full bg-[#6B3E23] px-3 py-1 text-[11.5px] font-semibold text-[#FDFBF8] hover:bg-[#58321C] cursor-pointer"
                >
                  Save in My Profile
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowUserProfile(true)}
                className="rounded-full border border-[#C99B6B] bg-[#FDFBF8] px-3 py-1 text-[11.5px] font-semibold text-[#4A2B18] hover:bg-[#F5E7D6] cursor-pointer"
              >
                Fill Here
              </button>
            </div>
          </div>
        )}

        {isAuthenticated && hasSavedBasicDetails && (
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#285A34]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BAD2B5] bg-[#EAF2E8] px-3 py-1 font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Saved basic details ready ({savedProfile?.fullName})
              {savedProfile?.resumeDocument?.originalName
                ? ` · Resume: ${savedProfile.resumeDocument.originalName}`
                : ""}
            </span>
          </div>
        )}

        {/* Optional Details & Test Account Toggles */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!isAuthenticated}
            onClick={() => setShowUserProfile((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
              showUserProfile
                ? "bg-[#6B3E23] text-[#FDFBF8] border-[#6B3E23]"
                : "bg-[#F6EDE1] text-[#5B3B25] border-[#E3D0B8] hover:bg-[#ECDCC7]"
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            <span>
              {showUserProfile
                ? "Hide My Form Details"
                : "Add Your Form Details (Optional)"}
            </span>
          </button>

          <button
            type="button"
            disabled={!isAuthenticated}
            onClick={() => setShowTestAccount((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
              showTestAccount
                ? "bg-[#6B3E23] text-[#FDFBF8] border-[#6B3E23]"
                : "bg-[#F6EDE1] text-[#5B3B25] border-[#E3D0B8] hover:bg-[#ECDCC7]"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>
              {showTestAccount
                ? "Hide Website Logins"
                : "Add Website Logins (Optional)"}
            </span>
          </button>
        </div>

        {/* Collapsible Form-Filling Profile */}
        {showUserProfile && (
          <div className="rounded-3xl bg-[#F8EFE3] border border-[#E6D4BF] p-4 sm:p-5 space-y-3">
            <div>
              <p className="text-[13.5px] font-bold text-[#2D1A10]">
                Details for filling forms automatically
              </p>
              <p className="text-[12px] text-[#7A5C47]">
                Only used when a task needs to fill an application or checkout
                form. WebPilot will still pause before submitting.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input
                type="text"
                value={profileFullName}
                onChange={(e) => setProfileFullName(e.target.value)}
                placeholder="Full name"
                className="rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
              />
              <input
                type="email"
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                placeholder="Email address"
                className="rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
              />
              <input
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="Phone number"
                className="rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
              />
              <input
                type="text"
                value={profileAge}
                onChange={(e) => setProfileAge(e.target.value)}
                placeholder="Age"
                className="rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
              />
              <input
                type="text"
                value={profileLocation}
                onChange={(e) => setProfileLocation(e.target.value)}
                placeholder="Address / City"
                className="rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
              />
              <input
                type="url"
                value={profileResumeUrl}
                onChange={(e) => setProfileResumeUrl(e.target.value)}
                placeholder="Professional link (LinkedIn / Portfolio / Website)"
                className="rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Collapsible Optional Website Logins (1 or multiple supplier sites) */}
        {showTestAccount && (
          <div className="rounded-3xl bg-[#F8EFE3] border border-[#E6D4BF] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-bold text-[#2D1A10]">
                  Test account logins (1 or multiple supplier sites)
                </p>
                <p className="text-[12px] text-[#7A5C47]">
                  Add one shared login or separate logins for each supplier website.
                </p>
              </div>
              {siteAccounts.length < 5 && (
                <button
                  type="button"
                  onClick={() =>
                    setSiteAccounts((prev) => [
                      ...prev,
                      { site: "", username: "", password: "" },
                    ])
                  }
                  className="wp-btn-cream inline-flex items-center gap-1 rounded-full border border-[#DFC9AF] bg-[#FDFBF8] px-3 py-1.5 text-[11.5px] font-semibold text-[#4A2B18] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Site Login</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {siteAccounts.map((acct, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-center"
                >
                  <input
                    type="text"
                    value={acct.site}
                    onChange={(e) =>
                      setSiteAccounts((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, site: e.target.value } : row
                        )
                      )
                    }
                    placeholder={`Site ${idx + 1} name or URL (optional)`}
                    className="sm:col-span-4 rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={acct.username}
                    onChange={(e) =>
                      setSiteAccounts((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, username: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Username or email"
                    className="sm:col-span-4 rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
                  />
                  <div className="sm:col-span-4 flex items-center gap-2">
                    <input
                      type="password"
                      value={acct.password}
                      onChange={(e) =>
                        setSiteAccounts((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, password: e.target.value }
                              : row
                          )
                        )
                      }
                      placeholder="Password"
                      className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] focus:border-[#9E6D43] focus:outline-none"
                    />
                    {siteAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSiteAccounts((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="Remove site login"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8B3AC] bg-[#FBE5E2] text-[#9A2F26] hover:bg-[#F6D3CD] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-[13px] font-medium ${
              feedback.type === "success"
                ? "bg-[#EAF2E8] border-[#C1D8BD] text-[#285A34]"
                : "bg-[#FBE5E2] border-[#E8B3AC] text-[#9A2F26]"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {/* Quick Example Chips */}
        <div className="space-y-2">
          <p className="text-[12px] font-semibold text-[#7A5C47]">
            Need inspiration? Try one of these:
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {EXAMPLE_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={!isAuthenticated}
                onClick={() => handleSuggestionClick(suggestion)}
                className="group flex items-start justify-between gap-2 rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] px-3.5 py-2.5 text-left text-[12px] leading-snug text-[#4A2B18] transition-all hover:border-[#C89B6E] hover:bg-[#F3E6D6] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="line-clamp-2">{suggestion}</span>
                <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9E6D43] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            ))}
          </div>
        </div>
      </form>
    </section>
  );
});
