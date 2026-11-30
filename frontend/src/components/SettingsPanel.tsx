"use client";

import { memo } from "react";
import { CalendarClock, Eye, Layers, Monitor, ShieldCheck, Volume2 } from "lucide-react";
import type { SystemHealthState } from "./Header";

interface SettingsPanelProps {
  healthState: SystemHealthState;
  isAuthenticated?: boolean;
  autoOpenPreview: boolean;
  onToggleAutoOpenPreview: (next: boolean) => void;
  defaultHeadless: boolean;
  onToggleDefaultHeadless: (next: boolean) => void;
  totalTasksCount: number;
  totalSchedulesCount: number;
  aiVoiceEnabled: boolean;
  onToggleAiVoice: (next: boolean) => void;
}

export const SettingsPanel = memo(function SettingsPanel({
  healthState,
  isAuthenticated = true,
  autoOpenPreview,
  onToggleAutoOpenPreview,
  defaultHeadless,
  onToggleDefaultHeadless,
  totalTasksCount,
  totalSchedulesCount,
  aiVoiceEnabled,
  onToggleAiVoice,
}: SettingsPanelProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-[#2D1A10]">
          Settings
        </h2>
        <p className="text-[14px] text-[#7A5C47]">
          Choose how your browser opens and check if everything is connected.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="wp-surface wp-animate-enter space-y-4 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F3E5D4] text-[#6B3E23]">
              <Eye className="h-4.5 w-4.5" />
            </span>
            <p className="text-[15px] font-bold text-[#2D1A10]">
              Browser View Preferences
            </p>
          </div>

          <label className="flex items-start justify-between gap-4 rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4 cursor-pointer hover:border-[#CFAF8C] transition-colors">
            <div>
              <p className="text-[14px] font-semibold text-[#2D1A10]">
                Show live browser automatically
              </p>
              <p className="mt-0.5 text-[12.5px] text-[#7A5C47]">
                Opens the browser stream right when a task starts working.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={!isAuthenticated}
              checked={autoOpenPreview}
              onChange={(e) => onToggleAutoOpenPreview(e.target.checked)}
              className="mt-1 h-4.5 w-4.5 accent-[#6B3E23] disabled:opacity-45 cursor-pointer"
            />
          </label>

          <label className="flex items-start justify-between gap-4 rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4 cursor-pointer hover:border-[#CFAF8C] transition-colors">
            <div>
              <p className="text-[14px] font-semibold text-[#2D1A10]">
                Quiet background browser mode
              </p>
              <p className="mt-0.5 text-[12.5px] text-[#7A5C47]">
                Runs the browser invisibly in the background by default (you can still watch it here).
              </p>
            </div>
            <input
              type="checkbox"
              disabled={!isAuthenticated}
              checked={defaultHeadless}
              onChange={(e) => onToggleDefaultHeadless(e.target.checked)}
              className="mt-1 h-4.5 w-4.5 accent-[#6B3E23] disabled:opacity-45 cursor-pointer"
            />
          </label>
                    <label className="flex items-start justify-between gap-4 rounded-3xl border border-[#E7D5C0] bg-[#FAF3EA] p-4 cursor-pointer hover:border-[#CFAF8C] transition-colors">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#2D1A10]">
                <Volume2 className="h-4 w-4 text-[#8E5731]" />
                AI Voice Narration
              </p>
              <p className="mt-0.5 text-[12.5px] text-[#7A5C47]">
                Reads out each step, approval prompt, and final result aloud while tasks run.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={!isAuthenticated}
              checked={aiVoiceEnabled}
              onChange={(e) => onToggleAiVoice(e.target.checked)}
              className="mt-1 h-4.5 w-4.5 accent-[#6B3E23] disabled:opacity-45 cursor-pointer"
            />
          </label>
        </div>

        <div className="wp-surface wp-animate-enter wp-stagger-1 space-y-4 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F3E5D4] text-[#6B3E23]">
              <Monitor className="h-4.5 w-4.5" />
            </span>
            <p className="text-[15px] font-bold text-[#2D1A10]">
              Workspace Summary
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-3.5">
              <p className="text-[11.5px] font-medium text-[#7A5C47]">
                Assistant Status
              </p>
              <p className="mt-1 text-[14px] font-bold text-[#2D1A10]">
                {healthState === "ready"
                  ? "Ready"
                  : healthState === "checking"
                    ? "Connecting"
                    : "Offline"}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-3.5">
              <p className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#7A5C47]">
                <Layers className="h-3.5 w-3.5 text-[#8E5731]" />
                Saved Tasks
              </p>
              <p className="mt-1 text-[16px] font-bold text-[#2D1A10]">
                {totalTasksCount}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E7D5C0] bg-[#FAF3EA] p-3.5">
              <p className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#7A5C47]">
                <CalendarClock className="h-3.5 w-3.5 text-[#8E5731]" />
                Weekly Jobs
              </p>
              <p className="mt-1 text-[16px] font-bold text-[#2D1A10]">
                {totalSchedulesCount}
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-[#C1D8BD] bg-[#EAF2E8] p-4 text-[13px] text-[#285A34]">
            <p className="inline-flex items-center gap-2 font-bold">
              <ShieldCheck className="h-4 w-4" />
              Always asks before final actions
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed">
              Whenever a task reaches a submit button, login, or checkout page, WebPilot pauses and waits for your approval first.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
});
