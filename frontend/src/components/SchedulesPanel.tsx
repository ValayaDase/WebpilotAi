"use client";

import { memo, useState, type FormEvent } from "react";
import {
  CalendarClock,
  Loader2,
  Play,
  Plus,
  Power,
  Trash2,
} from "lucide-react";
import { GlassBadge } from "@/components/glassyui/glass-badge";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassInput } from "@/components/glassyui/glass-input";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import { GlassTextarea } from "@/components/glassyui/glass-textarea";
import type {
  CreateSchedulePayload,
  ScheduleFrequency,
  ScheduledJob,
} from "@/types/task";

const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

interface SchedulesPanelProps {
  jobs: ScheduledJob[];
  isLoading: boolean;
  onCreateJob: (payload: CreateSchedulePayload) => Promise<void>;
  onRunNow: (jobId: string) => Promise<void>;
  onToggleJob: (jobId: string, enabled: boolean) => Promise<void>;
  onDeleteJob: (jobId: string) => Promise<void>;
}

export const SchedulesPanel = memo(function SchedulesPanel({
  jobs,
  isLoading,
  onCreateJob,
  onRunNow,
  onToggleJob,
  onDeleteJob,
}: SchedulesPanelProps) {
  const [name, setName] = useState("Weekly Supplier Restock Check");
  const [instruction, setInstruction] = useState(
    "Open three supplier sites with my test account, compare the listings, fill the cart on the best one, and stop at checkout for my approval."
  );
  const [frequency, setFrequency] = useState<ScheduleFrequency>("weekly");
  const [dayOfWeek, setDayOfWeek] = useState<number>(1);
  const [timeOfDay, setTimeOfDay] = useState("09:00");
  const [testUsername, setTestUsername] = useState("");
  const [testPassword, setTestPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !instruction.trim()) {
      setFeedback("Please enter both a job name and instruction.");
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const hasAccount =
        testUsername.trim().length > 0 || testPassword.length > 0;

      await onCreateJob({
        name: name.trim(),
        instruction: instruction.trim(),
        frequency,
        dayOfWeek,
        timeOfDay,
        headless: true,
        preferences: {
          maxResults: 10,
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
      setTestPassword("");
      setFeedback("Scheduled job created.");
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Failed to create schedule."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRunNow = async (jobId: string) => {
    setBusyJobId(jobId);
    setFeedback(null);
    try {
      await onRunNow(jobId);
      setFeedback(
        "Job fired! A new task has been created and is running in the background."
      );
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Failed to run job."
      );
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-[#FAF8F5] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
          Weekly &amp; Recurring Jobs
        </h2>
        <p className="text-sm text-[#F5E6D8] drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
          Schedule recurring browser workflows (like weekly supplier comparisons)
          and test-run them anytime.
        </p>
      </div>

      {/* Create Scheduled Job Card */}
      <GlassPanel
        variant="panel"
        preset="standard"
        lens={false}
        className="rounded-2xl border border-white/22 bg-[#160A07]/48 p-5 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.28)] backdrop-blur-md sm:p-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F4D6BC]">
            <CalendarClock className="h-4 w-4 text-amber-400" />
            <span>New Scheduled Job</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <GlassInput
              label="Job Name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border-white/22 bg-black/35 px-3.5 py-2 text-sm text-[#FAF5F0]"
            />

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#E5D3C3]">Frequency</span>
                <select
                  value={frequency}
                  onChange={(e) =>
                    setFrequency(e.target.value as ScheduleFrequency)
                  }
                  className="w-full rounded-xl border border-white/22 bg-black/35 px-2.5 py-2 text-xs font-medium text-[#FAF5F0] outline-none focus:border-amber-400"
                >
                  <option value="weekly">Weekly</option>
                  <option value="daily">Daily</option>
                  <option value="hourly">Hourly</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#E5D3C3]">Day</span>
                <select
                  value={dayOfWeek}
                  disabled={frequency !== "weekly"}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/22 bg-black/35 px-2 py-2 text-xs font-medium text-[#FAF5F0] outline-none focus:border-amber-400 disabled:opacity-50"
                >
                  {DAYS_OF_WEEK.map((day, index) => (
                    <option key={day} value={index}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium text-[#E5D3C3]">Time</span>
                <input
                  type="time"
                  value={timeOfDay}
                  disabled={frequency === "hourly"}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="w-full rounded-xl border border-white/22 bg-black/35 px-2 py-2 text-xs font-medium text-[#FAF5F0] outline-none focus:border-amber-400 disabled:opacity-50"
                />
              </label>
            </div>
          </div>

          <GlassTextarea
            label="Agent Instruction"
            rows={3}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            className="rounded-xl border-white/22 bg-black/35 px-3.5 py-2.5 text-sm text-[#FAF5F0]"
          />

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/18 bg-black/25 p-3.5 sm:grid-cols-2">
            <GlassInput
              label="Optional Test Account Username"
              type="text"
              value={testUsername}
              onChange={(e) => setTestUsername(e.target.value)}
              placeholder="buyer-test@example.com"
              className="rounded-lg border-white/22 bg-black/40 px-3 py-1.5 text-xs text-[#FAF5F0]"
            />
            <GlassInput
              label="Optional Test Account Password"
              type="password"
              value={testPassword}
              onChange={(e) => setTestPassword(e.target.value)}
              placeholder="••••••••"
              className="rounded-lg border-white/22 bg-black/40 px-3 py-1.5 text-xs text-[#FAF5F0]"
            />
          </div>

          {feedback && (
            <p className="rounded-xl border border-white/20 bg-white/[0.1] px-3.5 py-2 text-xs font-medium text-[#FAF5F0]">
              {feedback}
            </p>
          )}

          <div className="flex justify-end">
            <GlassButton
              type="submit"
              size="sm"
              variant="prominent"
              lens={false}
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Create Weekly Job</span>
            </GlassButton>
          </div>
        </form>
      </GlassPanel>

      {/* Scheduled Jobs List */}
      <GlassPanel
        variant="panel"
        preset="standard"
        lens={false}
        className="overflow-hidden rounded-2xl border border-white/22 bg-[#160A07]/48 p-0 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-md"
      >
        {isLoading && jobs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#DFCBB8]">
            Loading scheduled jobs...
          </div>
        ) : jobs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#DFCBB8]">
            No scheduled jobs yet. Create a weekly workflow above.
          </div>
        ) : (
          <ul className="divide-y divide-white/12">
            {jobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#FAF5F0]">
                      {job.name}
                    </p>
                    <GlassBadge
                      tone="neutral"
                      className="border border-white/20 bg-white/[0.1] text-[11px] font-medium capitalize text-[#FAF5F0]"
                    >
                      {job.frequency}
                      {job.frequency === "weekly"
                        ? ` · ${DAYS_OF_WEEK[job.dayOfWeek] ?? "Mon"} ${job.timeOfDay}`
                        : job.frequency === "daily"
                        ? ` · ${job.timeOfDay}`
                        : ""}
                    </GlassBadge>
                    <GlassBadge
                      dot
                      tone={job.enabled ? "green" : "neutral"}
                      className="text-[11px] font-semibold"
                    >
                      {job.enabled ? "Active" : "Paused"}
                    </GlassBadge>
                  </div>
                  <p className="line-clamp-2 text-xs text-[#DFCBB8]">
                    {job.instruction}
                  </p>
                  <p className="text-[11px] font-medium text-[#C8B29F]">
                    Next run: {new Date(job.nextRunAt).toLocaleString()}
                    {job.lastTaskId ? ` · Last task: ${job.lastTaskId}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <GlassButton
                    type="button"
                    size="sm"
                    variant="prominent"
                    lens={false}
                    disabled={busyJobId === job.id}
                    onClick={() => handleRunNow(job.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {busyJobId === job.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run Now</span>
                  </GlassButton>

                  <GlassButton
                    type="button"
                    size="sm"
                    variant="soft"
                    lens={false}
                    onClick={() => void onToggleJob(job.id, !job.enabled)}
                    title={job.enabled ? "Pause schedule" : "Enable schedule"}
                    className="rounded-lg border border-white/22 bg-white/[0.1] p-1.5 !text-[#FAF5F0]"
                  >
                    <Power className="h-3.5 w-3.5" />
                  </GlassButton>

                  <GlassButton
                    type="button"
                    size="sm"
                    variant="soft"
                    lens={false}
                    onClick={() => void onDeleteJob(job.id)}
                    title="Delete schedule"
                    className="rounded-lg border border-red-400/40 bg-red-500/15 p-1.5 !text-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </GlassButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </GlassPanel>
    </div>
  );
});

