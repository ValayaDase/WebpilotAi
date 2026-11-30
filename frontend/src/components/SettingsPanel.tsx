"use client";

import { memo, useState, type FormEvent } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  Monitor,
  Save,
  ShieldCheck,
  UserRound,
  Volume2,
} from "lucide-react";
import { updateUserProfile } from "@/lib/api";
import type { AuthUser, SavedUserProfile } from "@/types/task";
import type { SystemHealthState } from "./Header";

interface SettingsPanelProps {
  healthState: SystemHealthState;
  isAuthenticated?: boolean;
  currentUser?: AuthUser | null;
  onUserUpdated?: (user: AuthUser) => void;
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
  currentUser = null,
  onUserUpdated,
  autoOpenPreview,
  onToggleAutoOpenPreview,
  defaultHeadless,
  onToggleDefaultHeadless,
  totalTasksCount,
  totalSchedulesCount,
  aiVoiceEnabled,
  onToggleAiVoice,
}: SettingsPanelProps) {
  const savedProfile: SavedUserProfile = currentUser?.profile ?? {};
  const [fullName, setFullName] = useState(
    savedProfile.fullName || currentUser?.name || ""
  );
  const [email, setEmail] = useState(
    savedProfile.email || currentUser?.email || ""
  );
  const [phone, setPhone] = useState(savedProfile.phone || "");
  const [age, setAge] = useState(savedProfile.age || "");
  const [address, setAddress] = useState(
    savedProfile.address || savedProfile.location || ""
  );
  const [professionalLink, setProfessionalLink] = useState(
    savedProfile.professionalLink || savedProfile.portfolioOrResumeUrl || ""
  );
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isAuthenticated || isSavingProfile) return;
    setIsSavingProfile(true);
    setProfileMessage(null);
    setProfileError(null);
    try {
      const res = await updateUserProfile({
        fullName,
        email,
        phone,
        age,
        address,
        location: address,
        professionalLink,
        portfolioOrResumeUrl: professionalLink,
      });
      onUserUpdated?.(res.user);
      setProfileMessage(
        "Basic details saved! WebPilot will use them automatically whenever a form needs them."
      );
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Could not save your basic details."
      );
    } finally {
      setIsSavingProfile(false);
    }
  };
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

      {/* Saved Basic Details Card */}
      <form
        onSubmit={handleSaveProfile}
        className="wp-surface wp-animate-enter wp-stagger-2 space-y-5 rounded-[2rem] border border-[#E6D5C1] bg-[#FDFBF8] p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#F3E5D4] text-[#6B3E23]">
              <UserRound className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-[16px] font-bold text-[#2D1A10]">
                My Basic Details
              </p>
              <p className="text-[12.5px] text-[#7A5C47]">
                Save your general info once so WebPilot can fill forms faster. Any extra details or documents (like CV/Resume) needed for a task will pop up automatically when required.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              Full Name
            </label>
            <input
              type="text"
              disabled={!isAuthenticated}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-50 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              Email Address
            </label>
            <input
              type="email"
              disabled={!isAuthenticated}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-50 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              Phone Number
            </label>
            <input
              type="tel"
              disabled={!isAuthenticated}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-50 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              Age
            </label>
            <input
              type="text"
              disabled={!isAuthenticated}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="e.g. 21"
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-50 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              Address
            </label>
            <input
              type="text"
              disabled={!isAuthenticated}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, City, State, Pincode"
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-50 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[12px] font-semibold text-[#5B3B25]">
              Professional Link
            </label>
            <input
              type="url"
              disabled={!isAuthenticated}
              value={professionalLink}
              onChange={(e) => setProfessionalLink(e.target.value)}
              placeholder="LinkedIn, GitHub, or Portfolio URL"
              className="w-full rounded-2xl border border-[#DFCBB3] bg-[#FAF4EC] px-3.5 py-2.5 text-[13.5px] text-[#2D1A10] placeholder:text-[#9D826D] disabled:opacity-50 focus:border-[#9E6D43] focus:outline-none"
            />
          </div>
        </div>

        {profileMessage && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#BAD2B5] bg-[#EAF2E8] px-4 py-2.5 text-[12.5px] font-medium text-[#285A34]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{profileMessage}</span>
          </div>
        )}

        {profileError && (
          <div className="rounded-2xl border border-[#E8B3AC] bg-[#FBE5E2] px-4 py-2.5 text-[12.5px] font-medium text-[#9A2F26]">
            {profileError}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!isAuthenticated || isSavingProfile}
            className="wp-btn-brown inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-6 py-2.5 text-[13px] font-bold text-[#FDFBF8] shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            {isSavingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{isSavingProfile ? "Saving..." : "Save Basic Details"}</span>
          </button>
        </div>
      </form>
    </div>
  );
});
