"use client";

import { memo } from "react";
import { Cpu, Eye, Monitor, Server, ShieldCheck } from "lucide-react";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import type { SystemHealthState } from "./Header";

interface SettingsPanelProps {
  healthState: SystemHealthState;
  autoOpenPreview: boolean;
  onToggleAutoOpenPreview: (next: boolean) => void;
  defaultHeadless: boolean;
  onToggleDefaultHeadless: (next: boolean) => void;
  totalTasksCount: number;
  totalSchedulesCount: number;
}

export const SettingsPanel = memo(function SettingsPanel({
  healthState,
  autoOpenPreview,
  onToggleAutoOpenPreview,
  defaultHeadless,
  onToggleDefaultHeadless,
  totalTasksCount,
  totalSchedulesCount,
}: SettingsPanelProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-[#FAF8F5] drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
          Workspace Settings
        </h2>
        <p className="text-sm text-[#F5E6D8] drop-shadow-[0_1px_6px_rgba(0,0,0,0.6)]">
          Configure browser runtime behavior, live preview defaults, and inspect workspace status.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassPanel
          variant="panel"
          preset="standard"
          lens={false}
          className="space-y-4 rounded-2xl border border-white/22 bg-[#160A07]/48 p-5 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62)] backdrop-blur-md"
        >
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F4D6BC]">
            <Monitor className="h-4 w-4 text-amber-300" />
            <span>Execution Preferences</span>
          </p>

          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-white/15 bg-black/25 p-3.5">
            <div className="space-y-0.5">
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#FAF5F0]">
                <Eye className="h-3.5 w-3.5 text-amber-300" />
                <span>Auto-open Live Browser Preview on Submit &amp; Run</span>
              </p>
              <p className="text-xs text-[#DFCBB8]">
                Stream Chromium frames immediately inside the Active Task card when a new task starts.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoOpenPreview}
              onChange={(e) => onToggleAutoOpenPreview(e.target.checked)}
              className="mt-1 h-4 w-4 accent-amber-500"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-white/15 bg-black/25 p-3.5">
            <div className="space-y-0.5">
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-[#FAF5F0]">
                <Cpu className="h-3.5 w-3.5 text-amber-300" />
                <span>Run Playwright Chromium Headless by Default</span>
              </p>
              <p className="text-xs text-[#DFCBB8]">
                Enable to keep the OS desktop window hidden while still streaming live frames via CDP to the dashboard.
              </p>
            </div>
            <input
              type="checkbox"
              checked={defaultHeadless}
              onChange={(e) => onToggleDefaultHeadless(e.target.checked)}
              className="mt-1 h-4 w-4 accent-amber-500"
            />
          </label>
        </GlassPanel>

        <GlassPanel
          variant="panel"
          preset="standard"
          lens={false}
          className="space-y-4 rounded-2xl border border-white/22 bg-[#160A07]/48 p-5 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62)] backdrop-blur-md"
        >
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F4D6BC]">
            <Server className="h-4 w-4 text-amber-300" />
            <span>Runtime &amp; Safety Overview</span>
          </p>

          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-xl border border-white/15 bg-black/25 p-3">
              <dt className="text-[#DFCBB8]">Backend Connection</dt>
              <dd className="mt-1 font-semibold capitalize text-[#FAF5F0]">
                {healthState === "ready"
                  ? "Connected (Healthy)"
                  : healthState === "checking"
                  ? "Checking..."
                  : "Offline"}
              </dd>
            </div>
            <div className="rounded-xl border border-white/15 bg-black/25 p-3">
              <dt className="text-[#DFCBB8]">Recorded Tasks / Schedules</dt>
              <dd className="mt-1 font-semibold text-[#FAF5F0]">
                {totalTasksCount} tasks · {totalSchedulesCount} schedules
              </dd>
            </div>
            <div className="rounded-xl border border-white/15 bg-black/25 p-3 sm:col-span-2">
              <dt className="inline-flex items-center gap-1.5 text-[#DFCBB8]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                <span>Safety &amp; Optimization Architecture</span>
              </dt>
              <dd className="mt-1 leading-relaxed text-[#FAF5F0]">
                HITL pauses are always enforced before form submission, login, checkout, or payment. Parallel research uses a bounded 3-worker isolated Playwright pool with tracker blocking and progressive streaming.
              </dd>
            </div>
          </dl>
        </GlassPanel>
      </div>
    </div>
  );
});
