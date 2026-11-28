"use client";

import { useState, type FormEvent } from "react";
import {
  CalendarClock,
  Loader2,
  Play,
  Plus,
  Power,
  Trash2,
} from "lucide-react";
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

export function SchedulesPanel({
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
        <h2 className="text-2xl font-semibold tracking-tight text-[#2B211B]">
          Weekly &amp; Recurring Jobs
        </h2>
        <p className="text-sm text-[#81746A]">
          Schedule recurring browser workflows (like weekly supplier comparisons)
          and test-run them anytime.
        </p>
      </div>

      {/* Create Scheduled Job Card */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-[#E8DED3] bg-white p-5 shadow-xs sm:p-6"
      >
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#967354]">
          <CalendarClock className="h-4 w-4" />
          <span>New Scheduled Job</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#493629]">Job Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-3.5 py-2 text-sm text-[#30251F] outline-none focus:border-[#967354]"
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#493629]">Frequency</span>
              <select
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as ScheduleFrequency)
                }
                className="w-full rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-2.5 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354]"
              >
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
                <option value="hourly">Hourly</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#493629]">Day</span>
              <select
                value={dayOfWeek}
                disabled={frequency !== "weekly"}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="w-full rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-2 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354] disabled:opacity-50"
              >
                {DAYS_OF_WEEK.map((day, index) => (
                  <option key={day} value={index}>
                    {day}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-[#493629]">Time</span>
              <input
                type="time"
                value={timeOfDay}
                disabled={frequency === "hourly"}
                onChange={(e) => setTimeOfDay(e.target.value)}
                className="w-full rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-2 py-2 text-xs text-[#30251F] outline-none focus:border-[#967354] disabled:opacity-50"
              />
            </label>
          </div>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="font-medium text-[#493629]">Agent Instruction</span>
          <textarea
            rows={3}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            className="w-full rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#30251F] outline-none focus:border-[#967354]"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E8DED3] bg-[#FAF8F5] p-3.5 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#493629]">
              Optional Test Account Username
            </span>
            <input
              type="text"
              value={testUsername}
              onChange={(e) => setTestUsername(e.target.value)}
              placeholder="buyer-test@example.com"
              className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-1.5 text-xs text-[#30251F] outline-none focus:border-[#967354]"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-[#493629]">
              Optional Test Account Password
            </span>
            <input
              type="password"
              value={testPassword}
              onChange={(e) => setTestPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-[#E8DED3] bg-white px-3 py-1.5 text-xs text-[#30251F] outline-none focus:border-[#967354]"
            />
          </label>
        </div>

        {feedback && (
          <p className="rounded-xl border border-[#E8DED3] bg-[#FAF8F5] px-3.5 py-2 text-xs text-[#493629]">
            {feedback}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#493629] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B] disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Create Weekly Job</span>
          </button>
        </div>
      </form>

      {/* Scheduled Jobs List */}
      <div className="rounded-2xl border border-[#E8DED3] bg-white shadow-xs">
        {isLoading && jobs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#81746A]">
            Loading scheduled jobs...
          </div>
        ) : jobs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#81746A]">
            No scheduled jobs yet. Create a weekly workflow above.
          </div>
        ) : (
          <ul className="divide-y divide-[#E8DED3]">
            {jobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#2B211B]">
                      {job.name}
                    </p>
                    <span className="rounded-full border border-[#E8DED3] bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-medium capitalize text-[#493629]">
                      {job.frequency}
                      {job.frequency === "weekly"
                        ? ` · ${DAYS_OF_WEEK[job.dayOfWeek] ?? "Mon"} ${job.timeOfDay}`
                        : job.frequency === "daily"
                        ? ` · ${job.timeOfDay}`
                        : ""}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        job.enabled
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {job.enabled ? "Active" : "Paused"}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs text-[#81746A]">
                    {job.instruction}
                  </p>
                  <p className="text-[11px] text-[#81746A]">
                    Next run: {new Date(job.nextRunAt).toLocaleString()}
                    {job.lastTaskId ? ` · Last task: ${job.lastTaskId}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busyJobId === job.id}
                    onClick={() => handleRunNow(job.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#493629] px-3 py-1.5 text-xs font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B] disabled:opacity-60"
                  >
                    {busyJobId === job.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run Now</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void onToggleJob(job.id, !job.enabled)}
                    title={job.enabled ? "Pause schedule" : "Enable schedule"}
                    className="rounded-lg border border-[#E8DED3] bg-white p-1.5 text-[#81746A] transition-colors hover:border-[#C4A484] hover:text-[#493629]"
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void onDeleteJob(job.id)}
                    title="Delete schedule"
                    className="rounded-lg border border-[#E8DED3] bg-white p-1.5 text-[#81746A] transition-colors hover:border-red-300 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

