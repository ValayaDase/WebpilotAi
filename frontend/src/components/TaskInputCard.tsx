"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";
import type { CreateTaskPayload } from "@/types/task";

const EXAMPLE_SUGGESTIONS = [
  "Find React developer internships in Mumbai.",
  "Research the top 5 AI conferences in India.",
  "Compare information from multiple websites.",
  "Extract structured information from a webpage.",
];

interface TaskInputCardProps {
  onSubmitTask: (payload: CreateTaskPayload) => Promise<void>;
}

interface FeedbackState {
  type: "success" | "error";
  message: string;
}

export function TaskInputCard({ onSubmitTask }: TaskInputCardProps) {
  const [instruction, setInstruction] = useState("");
  const [maxResults, setMaxResults] = useState<number>(10);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSuggestionClick = (suggestion: string) => {
    setInstruction(suggestion);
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

    setIsSubmitting(true);
    setFeedback(null);

    try {
      await onSubmitTask({
        instruction: trimmed,
        preferences: {
          maxResults,
        },
      });
      setInstruction("");
      setFeedback({
        type: "success",
        message: "Task submitted and queued as pending.",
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
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#967354]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>New Instruction</span>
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
          placeholder="What would you like WebPilot to do?"
          className="w-full resize-y rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-4 py-3.5 text-sm leading-relaxed text-[#30251F] placeholder:text-[#81746A] outline-none transition-colors focus:border-[#967354] focus:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:text-base"
        />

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

        <div className="flex flex-col gap-4 border-t border-[#E8DED3] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[#81746A]">
            Tasks are queued with status{" "}
            <span className="font-mono text-[#493629]">pending</span> for
            future agent execution.
          </p>

          <button
            type="submit"
            disabled={isSubmitting}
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

