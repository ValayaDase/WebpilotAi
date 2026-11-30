"use client";

import { memo, useState, type FormEvent } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  Zap,
} from "lucide-react";
import type {
  CreateSchedulePayload,
  ScheduledJob,
  ScheduleFrequency,
  SiteTestAccount,
} from "@/types/task";
import { formatTaskDate } from "./taskUiHelpers";

const DAY_NAMES = [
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
  isAuthenticated?: boolean;
  onCreateJob: (payload: CreateSchedulePayload) => Promise<void>;
  onRunNow: (jobId: string) => Promise<void>;
  onToggleJob: (jobId: string, enabled: boolean) => Promise<void>;
  onDeleteJob: (jobId: string) => Promise<void>;
}

export const SchedulesPanel = memo(function SchedulesPanel({
  jobs,
  isLoading,
  isAuthenticated = true,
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
  const [siteAccounts, setSiteAccounts] = useState<SiteTestAccount[]>([
    { site: "", username: "", password: "" },
  ]);
  const [isSaving, setIsSaving] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !instruction.trim()) {
      setFeedback("Please enter both a job name and what WebPilot should do.");
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const validAccounts = siteAccounts
        .map((acct) => ({
          site: acct.site.trim(),
          username: acct.username.trim(),
          password: acct.password,
        }))
        .filter((acct) => acct.username.length > 0 || acct.password.length > 0);
      const hasAccount = validAccounts.length > 0;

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
                  username: validAccounts[0].username,
                  password: validAccounts[0].password,
                },
                testAccounts: validAccounts,
              }
            : {}),
        },
      });
      setSiteAccounts([{ site: "", username: "", password: "" }]);
      setFeedback("Weekly job saved! It will run automatically on schedule.");
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Could not save weekly job."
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
      setFeedback("Job started! Opening Tasks so you can watch it work live.");
    } catch (error) {
      setFeedback(
        error instanceof Error ? error.message : "Could not start this job."
      );
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-[#2D1A10]">
          Weekly &amp; Recurring Jobs
        </h2>
        <p className="text-[14px] text-[#7A5C47]">
          Set up tasks that repeat automatically (such as checking supplier
          prices every week) and test-run them anytime.
        </p>
      </div>

      {/* Create Scheduled Job Card */}
      <div className="wp-surface wp-animate-enter rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm sm:p-7">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F3E5D4] text-[#6B3E23]">
              <CalendarClock className="h-4.5 w-4.5" />
            </span>
            <p className="text-[15px] font-bold text-[#2D1A10]">
              Create a Repeating Job
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-[12px] font-semibold text-[#5B3B25]">
                Job Name
              </label>
              <input
                type="text"
                disabled={!isAuthenticated}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Weekly Supplier Restock Check"
                className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[#5B3B25]">
                How Often
              </label>
              <select
                disabled={!isAuthenticated}
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as ScheduleFrequency)
                }
                className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none cursor-pointer"
              >
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
                <option value="hourly">Every Hour</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-[#5B3B25]">
                {frequency === "weekly" ? "Day & Time" : "Time"}
              </label>
              <div className="flex gap-2">
                {frequency === "weekly" && (
                  <select
                    disabled={!isAuthenticated}
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(Number(e.target.value))}
                    className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3 py-2.5 text-[13px] text-[#2D1A10] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none cursor-pointer"
                  >
                    {DAY_NAMES.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day.slice(0, 3)}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="time"
                  disabled={!isAuthenticated}
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3 py-2.5 text-[13px] text-[#2D1A10] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              What should WebPilot do?
            </label>
            <textarea
              rows={3}
              disabled={!isAuthenticated}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[#5B3B25]">
                Optional Supplier / Website Logins
              </span>
              {siteAccounts.length < 5 && (
                <button
                  type="button"
                  disabled={!isAuthenticated}
                  onClick={() =>
                    setSiteAccounts((prev) => [
                      ...prev,
                      { site: "", username: "", password: "" },
                    ])
                  }
                  className="wp-btn-cream inline-flex items-center gap-1 rounded-full border border-[#DFC9AF] bg-[#FDFBF8] px-3 py-1 text-[11.5px] font-semibold text-[#4A2B18] disabled:opacity-45 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Site Login</span>
                </button>
              )}
            </div>

            {siteAccounts.map((acct, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-center"
              >
                <input
                  type="text"
                  disabled={!isAuthenticated}
                  value={acct.site}
                  onChange={(e) =>
                    setSiteAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, site: e.target.value } : row
                      )
                    )
                  }
                  placeholder={`Supplier ${idx + 1} name / URL (optional)`}
                  className="sm:col-span-4 rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none"
                />
                <input
                  type="text"
                  disabled={!isAuthenticated}
                  value={acct.username}
                  onChange={(e) =>
                    setSiteAccounts((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, username: e.target.value } : row
                      )
                    )
                  }
                  placeholder="Optional site username / email"
                  className="sm:col-span-4 rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none"
                />
                <div className="sm:col-span-4 flex items-center gap-2">
                  <input
                    type="password"
                    disabled={!isAuthenticated}
                    value={acct.password}
                    onChange={(e) =>
                      setSiteAccounts((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, password: e.target.value } : row
                        )
                      )
                    }
                    placeholder="Optional site password"
                    className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FDFBF8] px-3.5 py-2.5 text-[13px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-55 focus:border-[#9E6D43] focus:outline-none"
                  />
                  {siteAccounts.length > 1 && (
                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      onClick={() =>
                        setSiteAccounts((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label="Remove site login"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8B3AC] bg-[#FBE5E2] text-[#9A2F26] hover:bg-[#F6D3CD] disabled:opacity-45 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {feedback && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#D8B892] bg-[#FAF2E7] px-4 py-2.5 text-[12.5px] font-medium text-[#5B3B25]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#6B3E23]" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!isAuthenticated || isSaving}
              className="wp-btn-brown inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-5 py-2.5 text-[13px] font-bold text-[#FDFBF8] shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{isSaving ? "Saving..." : "Save Weekly Job"}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Saved Schedules List */}
      <div className="wp-surface wp-animate-enter wp-stagger-1 overflow-hidden rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] shadow-sm">
        <div className="flex items-center justify-between border-b border-[#E7D5C0] bg-[#F8EFE3] px-6 py-4">
          <div>
            <h3 className="text-[16px] font-bold text-[#2D1A10]">
              Saved Routines ({jobs.length})
            </h3>
            <p className="text-[12.5px] text-[#7A5C47]">
              Pause, delete, or test-run any saved routine anytime.
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#EFE2D1]">
          {isLoading && jobs.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#7A5C47]">
              <Loader2 className="h-4 w-4 animate-spin text-[#7A4B2A]" />
              <span>Loading your weekly jobs...</span>
            </div>
          ) : jobs.length === 0 ? (
            <div className="px-6 py-10 text-center text-[13px] text-[#7A5C47]">
              No repeating jobs yet. Create your first one above!
            </div>
          ) : (
            jobs.map((job) => {
              const isBusy = busyJobId === job.id;
              return (
                <div
                  key={job.id}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[#FAF4EC]/65 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-bold text-[#2D1A10]">
                        {job.name}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          job.enabled
                            ? "border-[#BAD2B5] bg-[#E6EFE4] text-[#285A34]"
                            : "border-[#D6C6B6] bg-[#EDE5DD] text-[#695244]"
                        }`}
                      >
                        {job.enabled ? "Active" : "Paused"}
                      </span>
                      <span className="rounded-full border border-[#DFC8AD] bg-[#F3E8D9] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B3B25]">
                        {job.frequency === "weekly"
                          ? `Every ${DAY_NAMES[job.dayOfWeek] ?? "week"} at ${job.timeOfDay}`
                          : job.frequency === "daily"
                            ? `Daily at ${job.timeOfDay}`
                            : "Hourly"}
                      </span>
                    </div>

                    <p className="text-[13px] text-[#6F523D] line-clamp-2">
                      {job.instruction}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-[11.5px] text-[#8A6D57]">
                      <span>Next run: {formatTaskDate(job.nextRunAt)}</span>
                      {job.lastRunAt && (
                        <span>Last run: {formatTaskDate(job.lastRunAt)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!isAuthenticated || isBusy}
                      onClick={() => void handleRunNow(job.id)}
                      className="wp-btn-brown inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-4 py-2 text-[12px] font-semibold text-[#FDFBF8] shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Zap className="h-3.5 w-3.5" />
                      )}
                      <span>Run Now</span>
                    </button>

                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      onClick={() => void onToggleJob(job.id, !job.enabled)}
                      className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-3.5 py-2 text-[12px] font-semibold text-[#4A2B18] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {job.enabled ? (
                        <>
                          <Pause className="h-3.5 w-3.5 text-[#7A4B2A]" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 text-[#7A4B2A]" />
                          <span>Enable</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!isAuthenticated}
                      onClick={() => void onDeleteJob(job.id)}
                      aria-label={`Delete ${job.name}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8B3AC] bg-[#FBE5E2] text-[#9A2F26] hover:bg-[#F6D3CD] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
});
