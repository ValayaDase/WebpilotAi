"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import {
  PlusCircle,
  Sparkles,
  CheckCircle2,
  Clock,
  CalendarClock,
  Activity,
  ArrowRight,
  BellRing,
  TrendingUp,
  Layers,
  Lock,
  LogIn,
} from "lucide-react";
import { ScheduledJob, Task } from "@/types/task";
import {
  ACTIVE_TASK_STATUSES,
  APPROVAL_TASK_STATUSES,
  STATUS_BADGE_STYLES,
  formatTaskDate,
  getFriendlyStatusLabel,
  getTaskShortTitle,
} from "./taskUiHelpers";
import { WebPilotLogo } from "./WebPilotLogo";

interface DashboardAnalyticsProps {
  tasks: Task[];
  schedules: ScheduledJob[];
  isAuthenticated?: boolean;
  onOpenLogin?: () => void;
  onCreateTask: () => void;
  onGoToTasks: () => void;
  onGoToSchedules: () => void;
  onOpenTaskDetails: (task: Task) => void;
  onReviewApproval: (task: Task) => void;
}

interface DayBucket {
  key: string;
  label: string;
  fullDate: string;
  completed: number;
  inProgress: number;
  issues: number;
  total: number;
}

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function toDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const noopSubscribe = () => () => {};
const getClientTodayKey = () => toDayKey(new Date());
const getServerTodayKey = () => "";

export default function DashboardAnalytics({
  tasks,
  schedules,
  isAuthenticated = true,
  onOpenLogin,
  onCreateTask,
  onGoToTasks,
  onGoToSchedules,
  onOpenTaskDetails,
  onReviewApproval,
}: DashboardAnalyticsProps) {
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);
  const todayKey = useSyncExternalStore(
    noopSubscribe,
    getClientTodayKey,
    getServerTodayKey
  );

  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === "completed").length;
    const waitingApprovalTasks = tasks.filter((t) =>
      APPROVAL_TASK_STATUSES.has(t.status)
    );
    const active = tasks.filter(
      (t) =>
        ACTIVE_TASK_STATUSES.has(t.status) &&
        !APPROVAL_TASK_STATUSES.has(t.status)
    ).length;
    const issues = tasks.filter(
      (t) => t.status === "failed" || t.status === "stopped"
    ).length;
    const pendingOnly = tasks.filter((t) => t.status === "pending").length;
    const finishedOrFailed = completed + issues;
    const successRate =
      finishedOrFailed > 0
        ? Math.round((completed / finishedOrFailed) * 100)
        : total > 0
          ? 100
          : 0;
    const enabledSchedules = schedules.filter((s) => s.enabled).length;

    return {
      total,
      completed,
      waitingApprovalTasks,
      waitingCount: waitingApprovalTasks.length,
      active,
      issues,
      pendingOnly,
      successRate,
      enabledSchedules,
      totalSchedules: schedules.length,
    };
  }, [tasks, schedules]);

  const weeklyBuckets = useMemo<DayBucket[]>(() => {
    const buckets: DayBucket[] = [];
    const bucketMap = new Map<string, DayBucket>();

    if (!todayKey) {
      for (let i = 0; i < 7; i += 1) {
        buckets.push({
          key: `placeholder-${i}`,
          label: "—",
          fullDate: "Loading",
          completed: 0,
          inProgress: 0,
          issues: 0,
          total: 0,
        });
      }
      return buckets;
    }

    const [yearStr, monthStr, dayStr] = todayKey.split("-");
    const anchor = new Date(
      Number(yearStr),
      Number(monthStr) - 1,
      Number(dayStr)
    );

    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(anchor);
      d.setDate(anchor.getDate() - offset);
      const key = toDayKey(d);
      const bucket: DayBucket = {
        key,
        label: d.toLocaleDateString(undefined, { weekday: "short" }),
        fullDate: d.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
        completed: 0,
        inProgress: 0,
        issues: 0,
        total: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }

    for (const task of tasks) {
      if (!task.createdAt) continue;
      const d = new Date(task.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const bucket = bucketMap.get(toDayKey(d));
      if (!bucket) continue;
      bucket.total += 1;
      if (task.status === "completed") {
        bucket.completed += 1;
      } else if (task.status === "failed" || task.status === "stopped") {
        bucket.issues += 1;
      } else {
        bucket.inProgress += 1;
      }
    }

    return buckets;
  }, [tasks, todayKey]);

  const maxDayTotal = useMemo(
    () => Math.max(1, ...weeklyBuckets.map((b) => b.total)),
    [weeklyBuckets]
  );

  const selectedDay =
    weeklyBuckets.find((b) => b.key === hoveredDayKey) ??
    weeklyBuckets[weeklyBuckets.length - 1];

  const donutSegments = useMemo(() => {
    const raw = [
      {
        label: "Done",
        count: stats.completed,
        color: "#6B3E23",
        dotClass: "bg-[#6B3E23]",
      },
      {
        label: "In Progress",
        count: stats.active + stats.pendingOnly,
        color: "#C48A55",
        dotClass: "bg-[#C48A55]",
      },
      {
        label: "Needs Approval",
        count: stats.waitingCount,
        color: "#D97736",
        dotClass: "bg-[#D97736]",
      },
      {
        label: "Stopped / Issues",
        count: stats.issues,
        color: "#C56355",
        dotClass: "bg-[#C56355]",
      },
    ];
    const total = raw.reduce((acc, s) => acc + s.count, 0);
    const radius = 52;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const slices = raw
      .filter((item) => item.count > 0)
      .map((item) => {
        const fraction = total > 0 ? item.count / total : 0;
        const length = Math.max(0, fraction * circumference);
        const currentOffset = offset;
        offset += length;
        return {
          ...item,
          length,
          offset: currentOffset,
          percentage: total > 0 ? Math.round(fraction * 100) : 0,
        };
      });

    return {
      raw,
      total,
      radius,
      circumference,
      slices,
    };
  }, [stats]);

  const recentPreviewTasks = useMemo(() => tasks.slice(0, 4), [tasks]);

  return (
    <div className="space-y-6">
      {/* Hero Banner with Create Task CTA */}
      <section className="wp-hero-brown wp-animate-enter relative overflow-hidden rounded-[2rem] border border-[#6C432A] bg-gradient-to-br from-[#3A2215] via-[#5B3520] to-[#834F2D] p-6 text-[#FDFBF8] shadow-xl sm:p-8">
        {/* Decorative warm brown curved orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gradient-to-br from-[#C88E5B]/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 right-28 h-44 w-44 rounded-full bg-gradient-to-tr from-[#E3B483]/20 to-transparent"
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-2xl items-start gap-4 sm:gap-5">
            <WebPilotLogo
              size={64}
              variant="darkBadge"
              className="hidden sm:inline-flex mt-1 rounded-3xl p-2"
            />
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#52301D] px-3.5 py-1.5 text-[12px] font-semibold text-[#FFEBD4] border border-[#9E6B43]/60">
                <Sparkles className="h-3.5 w-3.5 wp-animate-sparkle text-[#FFD7A8]" />
                Your Personal Web Helper
              </span>

              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FDFBF8]">
                Track your tasks and see how your assistant is doing
              </h2>

              <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#F3DFCA]">
                View completed jobs, check tasks waiting for your confirmation, or
                jump straight into the Tasks workspace to start a new browser task
                and watch it work live.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={onCreateTask}
              title={isAuthenticated ? "Create Task" : "Sign in to create tasks"}
              className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#FDFBF8] to-[#F3E4D2] px-6 py-3.5 text-[14px] font-bold text-[#3A2215] shadow-xl shadow-[#1C0F08]/35 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xl active:scale-98 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer"
            >
              <PlusCircle className="h-5 w-5 text-[#7A4728] transition-transform duration-300 group-hover:rotate-90" />
              Create Task
              <ArrowRight className="h-4 w-4 text-[#7A4728] transition-transform duration-200 group-hover:translate-x-1" />
            </button>

            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={onGoToSchedules}
              title={isAuthenticated ? "Weekly Jobs" : "Sign in to manage weekly jobs"}
              className="inline-flex items-center gap-2 rounded-full bg-[#4A2B18] border border-[#C88E5B]/55 px-5 py-3.5 text-[13.5px] font-semibold text-[#FAF0E4] hover:bg-[#5E3823] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <CalendarClock className="h-4 w-4 text-[#F3C89A]" />
              Weekly Jobs
            </button>
          </div>
        </div>
      </section>

      {!isAuthenticated && (
        <section className="wp-animate-enter rounded-3xl border border-[#DFB989] bg-gradient-to-r from-[#FBE9D4] to-[#F4D9B8] p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#6B3E23] text-[#FDFBF8]">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[14.5px] font-bold text-[#2D1A10]">
                  Sign in to access your workspace
                </p>
                <p className="mt-0.5 text-[13px] text-[#6B4E3B]">
                  All buttons stay locked until you sign in. Your tasks, live browser sessions, and weekly jobs are saved privately to your account.
                </p>
              </div>
            </div>
            {onOpenLogin && (
              <button
                type="button"
                onClick={onOpenLogin}
                className="wp-btn-brown inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-5 py-2.5 text-[13px] font-bold text-[#FDFBF8] shadow-sm shrink-0 cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                <span>Login / Sign Up</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Pending Approval Alert Strip if user action is needed */}
      {stats.waitingCount > 0 && (
        <section className="wp-animate-enter wp-stagger-1 rounded-3xl bg-gradient-to-r from-[#F9E3C9] via-[#F4D6B4] to-[#EFC79E] border border-[#DDA974] p-4 sm:p-5 shadow-md shadow-[#6B3E23]/10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#7B4727] text-[#FDFBF8] shadow-sm">
                <BellRing className="h-5 w-5 wp-animate-bell" />
              </span>
              <div>
                <p className="text-[14.5px] font-bold text-[#3D2010]">
                  {stats.waitingCount}{" "}
                  {stats.waitingCount === 1
                    ? "task is waiting for your approval"
                    : "tasks are waiting for your approval"}
                </p>
                <p className="mt-0.5 text-[13px] text-[#683C21]">
                  {getTaskShortTitle(stats.waitingApprovalTasks[0])}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onReviewApproval(stats.waitingApprovalTasks[0])}
              className="wp-btn-brown inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-5 py-2.5 text-[13px] font-semibold text-[#FDFBF8] shadow-md shrink-0 cursor-pointer"
            >
              Review &amp; Approve
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* 4 Curved KPI Tracking Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="wp-surface wp-card-lift wp-animate-enter wp-stagger-1 group rounded-3xl border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#7A5C47]">
              Total Tasks
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F3E5D4] to-[#E6CEB2] text-[#6B3E23] transition-transform duration-300 group-hover:scale-110">
              <Layers className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#2D1A10]">
            {stats.total}
          </p>
          <p className="mt-1.5 text-[12px] text-[#7A5C47]">
            {stats.active > 0
              ? `${stats.active} currently working`
              : "All tasks tracked here"}
          </p>
        </div>

        <div className="wp-surface wp-card-lift wp-animate-enter wp-stagger-2 group rounded-3xl border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#7A5C47]">
              Completed
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E6EFE4] to-[#D2E3CF] text-[#2B6339] transition-transform duration-300 group-hover:scale-110">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#2D1A10]">
            {stats.completed}
          </p>
          <p className="mt-1.5 text-[12px] text-[#7A5C47]">
            {stats.total > 0
              ? `${stats.successRate}% completion score`
              : "No finished tasks yet"}
          </p>
        </div>

        <div className="wp-surface wp-card-lift wp-animate-enter wp-stagger-3 group rounded-3xl border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#7A5C47]">
              Needs Your Approval
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FBE7D0] to-[#F3CBA1] text-[#8E3C16] transition-transform duration-300 group-hover:scale-110">
              <Clock className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#2D1A10]">
            {stats.waitingCount}
          </p>
          <p className="mt-1.5 text-[12px] text-[#7A5C47]">
            {stats.waitingCount > 0
              ? "Paused safely before submit"
              : "Nothing waiting on you"}
          </p>
        </div>

        <div className="wp-surface wp-card-lift wp-animate-enter wp-stagger-4 group rounded-3xl border border-[#E6D5C1] bg-[#FDFBF8] p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#7A5C47]">
              Weekly Auto-Jobs
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EFE1D0] to-[#DEC3A3] text-[#5B3520] transition-transform duration-300 group-hover:scale-110">
              <CalendarClock className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold tracking-tight text-[#2D1A10]">
            {stats.enabledSchedules}
            <span className="ml-1.5 text-base font-medium text-[#8C6E58]">
              / {stats.totalSchedules}
            </span>
          </p>
          <p className="mt-1.5 text-[12px] text-[#7A5C47]">
            Active routines scheduled
          </p>
        </div>
      </section>

      {/* Visual Tracking Charts Grid */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 7-Day Activity Bar Chart */}
        <div className="wp-surface wp-animate-enter wp-stagger-2 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3E5D4] text-[#6B3E23]">
                  <TrendingUp className="h-4 w-4" />
                </span>
                <h3 className="text-[16px] font-bold text-[#2D1A10]">
                  Last 7 Days Activity
                </h3>
              </div>
              <p className="mt-1 text-[13px] text-[#7A5C47]">
                Hover over any day to inspect how many tasks ran.
              </p>
            </div>

            <div className="rounded-full bg-[#F5ECDF] border border-[#E4D1BA] px-3.5 py-1.5 text-[12px] font-semibold text-[#58351F]">
              {selectedDay.fullDate}: {selectedDay.total}{" "}
              {selectedDay.total === 1 ? "task" : "tasks"}
            </div>
          </div>

          <div className="mt-6 rounded-3xl bg-[#FBF6F0] border border-[#ECE0D1] p-4 sm:p-5">
            <div className="grid grid-cols-7 items-end gap-2.5 sm:gap-4 h-44">
              {weeklyBuckets.map((day, index) => {
                const heightPercent =
                  day.total > 0
                    ? Math.max(16, Math.round((day.total / maxDayTotal) * 100))
                    : 8;
                const completedRatio =
                  day.total > 0 ? (day.completed / day.total) * 100 : 0;
                const activeRatio =
                  day.total > 0 ? (day.inProgress / day.total) * 100 : 0;
                const isSelected = selectedDay.key === day.key;

                return (
                  <button
                    key={day.key}
                    type="button"
                    onMouseEnter={() => setHoveredDayKey(day.key)}
                    onFocus={() => setHoveredDayKey(day.key)}
                    className="group flex h-full flex-col items-center justify-end gap-2 cursor-pointer focus:outline-none"
                  >
                    <span className="text-[11px] font-semibold text-[#7A5C47] opacity-80 group-hover:opacity-100">
                      {day.total > 0 ? day.total : ""}
                    </span>

                    <div className="relative flex w-full max-w-[40px] flex-1 items-end justify-center rounded-full bg-[#EFE3D3]/80 p-1">
                      <div
                        style={{
                          height: `${heightPercent}%`,
                          animationDelay: `${index * 65}ms`,
                        }}
                        className={`wp-animate-bar relative w-full overflow-hidden rounded-full transition-transform duration-200 ${
                          day.total === 0
                            ? "bg-[#E5D4BF]"
                            : "bg-[#B87E4E] shadow-sm"
                        } ${isSelected ? "scale-x-105 ring-2 ring-[#8E5731]/40" : ""}`}
                      >
                        {day.total > 0 && (
                          <div className="flex h-full w-full flex-col justify-end">
                            {day.issues > 0 && (
                              <div
                                style={{
                                  height: `${Math.max(
                                    12,
                                    100 - completedRatio - activeRatio
                                  )}%`,
                                }}
                                className="w-full bg-[#C56355]"
                              />
                            )}
                            {day.inProgress > 0 && (
                              <div
                                style={{ height: `${activeRatio}%` }}
                                className="w-full bg-[#D79F69]"
                              />
                            )}
                            {day.completed > 0 && (
                              <div
                                style={{ height: `${completedRatio}%` }}
                                className="w-full bg-gradient-to-t from-[#5A321B] to-[#8C5632]"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <span
                      className={`text-[11.5px] font-semibold transition-colors ${
                        isSelected ? "text-[#4A2B18]" : "text-[#8A6D57]"
                      }`}
                    >
                      {day.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8DAC8] pt-3 text-[12px] text-[#6B4E3B]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#6B3E23]" />
                  Done
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D79F69]" />
                  Active / Approval
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#C56355]" />
                  Stopped / Issues
                </span>
              </div>
              <span className="text-[#8A6D57]">
                {selectedDay.completed} done · {selectedDay.inProgress} active
              </span>
            </div>
          </div>
        </div>

        {/* Status Breakdown Donut Chart */}
        <div className="wp-surface wp-animate-enter wp-stagger-3 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm lg:col-span-5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F3E5D4] text-[#6B3E23]">
              <Activity className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-[16px] font-bold text-[#2D1A10]">
                Task Status Breakdown
              </h3>
              <p className="text-[12.5px] text-[#7A5C47]">
                Live summary of all runs
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
              <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={donutSegments.radius}
                  fill="none"
                  stroke="#EFE2D1"
                  strokeWidth="15"
                />
                {donutSegments.slices.map((slice) => (
                  <circle
                    key={slice.label}
                    cx="70"
                    cy="70"
                    r={donutSegments.radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth="15"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(4, slice.length - 4)} ${donutSegments.circumference}`}
                    strokeDashoffset={-slice.offset}
                    className="wp-animate-ring transition-all duration-500"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-bold text-[#2D1A10]">
                  {donutSegments.total > 0 ? `${stats.successRate}%` : "0%"}
                </span>
                <span className="text-[11px] font-medium text-[#7A5C47]">
                  Success rate
                </span>
              </div>
            </div>

            <div className="w-full space-y-2.5">
              {donutSegments.raw.map((item) => {
                const pct =
                  donutSegments.total > 0
                    ? Math.round((item.count / donutSegments.total) * 100)
                    : 0;
                return (
                  <div
                    key={item.label}
                    className="flex items-center justify-between rounded-2xl bg-[#F8EFE3] border border-[#E8D7C3] px-3.5 py-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.dotClass}`}
                      />
                      <span className="text-[12.5px] font-semibold text-[#3B2315] truncate">
                        {item.label}
                      </span>
                    </div>
                    <span className="text-[12px] font-bold text-[#6B3E23]">
                      {item.count}{" "}
                      <span className="font-normal text-[#8A6D57]">
                        ({pct}%)
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Overview: Recent Tasks Snapshot + Weekly Jobs Snapshot */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="wp-surface wp-animate-enter wp-stagger-3 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#2D1A10]">
                Recent Task Activity
              </h3>
              <p className="text-[12.5px] text-[#7A5C47]">
                Click any task to inspect results, or open the Tasks tab to run
                something new.
              </p>
            </div>
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={onGoToTasks}
              className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[12.5px] font-semibold text-[#4A2B18] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Open Tasks
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 space-y-2.5">
            {recentPreviewTasks.length === 0 ? (
              <div className="rounded-3xl bg-[#F8EFE3] border border-dashed border-[#D8BFA3] px-5 py-8 text-center">
                <p className="text-[14px] font-semibold text-[#4A2B18]">
                  You haven&apos;t run any tasks yet
                </p>
                <p className="mt-1 text-[12.5px] text-[#7A5C47]">
                  Click &ldquo;Create Task&rdquo; above to tell WebPilot what to
                  look up or fill out for you.
                </p>
              </div>
            ) : (
              recentPreviewTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onOpenTaskDetails(task)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl bg-[#F9F2E8] border border-[#E7D5C0] px-4 py-3 text-left transition-all duration-200 hover:bg-[#F3E7D7] hover:border-[#D4B38E] cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#2D1A10] truncate">
                      {getTaskShortTitle(task)}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#8A6D57]">
                      {formatTaskDate(task.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11.5px] font-semibold ${STATUS_BADGE_STYLES[task.status]}`}
                  >
                    {getFriendlyStatusLabel(task.status)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="wp-surface wp-animate-enter wp-stagger-4 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#2D1A10]">
                Scheduled Weekly Jobs
              </h3>
              <p className="text-[12.5px] text-[#7A5C47]">
                Routines that run on repeat for you
              </p>
            </div>
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={onGoToSchedules}
              className="wp-btn-cream inline-flex items-center gap-1.5 rounded-full border border-[#DFC9AF] bg-[#FBF6F0] px-4 py-2 text-[12.5px] font-semibold text-[#4A2B18] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Manage
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 space-y-2.5">
            {schedules.length === 0 ? (
              <div className="rounded-3xl bg-[#F8EFE3] border border-dashed border-[#D8BFA3] px-5 py-8 text-center">
                <p className="text-[14px] font-semibold text-[#4A2B18]">
                  No weekly jobs yet
                </p>
                <p className="mt-1 text-[12.5px] text-[#7A5C47]">
                  Set up a weekly supplier or price check under Weekly Jobs.
                </p>
              </div>
            ) : (
              schedules.slice(0, 4).map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-[#F9F2E8] border border-[#E7D5C0] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#2D1A10] truncate">
                      {job.name}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#8A6D57]">
                      {job.frequency === "weekly"
                        ? `Every ${DAY_NAMES[job.dayOfWeek] ?? "week"} at ${job.timeOfDay}`
                        : job.frequency === "daily"
                          ? `Daily at ${job.timeOfDay}`
                          : "Runs every hour"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                      job.enabled
                        ? "bg-[#E6EFE4] text-[#285A34] border-[#BAD2B5]"
                        : "bg-[#EFE5D8] text-[#6E513C] border-[#D5BEA4]"
                    }`}
                  >
                    {job.enabled ? "Active" : "Paused"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
