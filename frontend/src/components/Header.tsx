"use client";

import { memo } from "react";
import { BellRing, Compass, Menu, Settings, User } from "lucide-react";
import { GlassBadge } from "@/components/glassyui/glass-badge";
import { GlassButton } from "@/components/glassyui/glass-button";
import type { AppNotification } from "@/types/task";
import { NotificationBell } from "./NotificationCenter";

export type SystemHealthState = "checking" | "ready" | "offline";

interface HeaderProps {
  title: string;
  healthState: SystemHealthState;
  pendingApprovalCount?: number;
  onReviewApprovals?: () => void;
  notifications?: AppNotification[];
  onMarkAllNotificationsRead?: () => void;
  onClearNotifications?: () => void;
  onSelectNotification?: (notification: AppNotification) => void;
  onOpenMobileMenu: () => void;
  onOpenSettings: () => void;
}

export const Header = memo(function Header({
  title,
  healthState,
  pendingApprovalCount = 0,
  onReviewApprovals,
  notifications = [],
  onMarkAllNotificationsRead = () => {},
  onClearNotifications = () => {},
  onSelectNotification = () => {},
  onOpenMobileMenu,
  onOpenSettings,
}: HeaderProps) {
  const statusConfig = {
    ready: {
      label: "System Ready",
      tone: "green" as const,
      pillClass:
        "border-emerald-400/35 bg-white/[0.12] text-[#FAF5F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] backdrop-blur-md",
    },
    checking: {
      label: "Checking",
      tone: "neutral" as const,
      pillClass:
        "border-white/22 bg-white/[0.1] text-[#FAF5F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-md",
    },
    offline: {
      label: "Backend Offline",
      tone: "orange" as const,
      pillClass:
        "border-amber-400/45 bg-amber-500/20 text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-md",
    },
  }[healthState];

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-2 border-b border-white/15 bg-[#150A07]/56 px-3 shadow-[0_8px_30px_-14px_rgba(0,0,0,0.45)] backdrop-blur-lg sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <GlassButton
          type="button"
          size="sm"
          variant="soft"
          lens={false}
          onClick={onOpenMobileMenu}
          className="inline-flex h-9 w-9 shrink-0 rounded-xl border border-white/22 bg-white/[0.12] p-0 !text-[#FAF5F0] lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </GlassButton>

        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#493629] text-[#FAF8F5] ring-1 ring-white/25 lg:hidden">
          <Compass className="h-4 w-4" />
        </div>

        <h1 className="truncate text-base font-semibold tracking-tight text-[#FAF8F5] drop-shadow-xs sm:text-lg">
          {title}
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {pendingApprovalCount > 0 && (
          <GlassButton
            type="button"
            size="sm"
            variant="soft"
            lens={false}
            onClick={onReviewApprovals}
            className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/50 bg-orange-500/20 px-2.5 py-1.5 text-xs font-semibold !text-orange-100 hover:bg-orange-500/30 sm:px-3"
            title="Pending form/checkout approvals require your response"
          >
            <BellRing className="h-3.5 w-3.5 text-orange-300" />
            <span className="hidden sm:inline">
              {pendingApprovalCount} Pending Approval
              {pendingApprovalCount > 1 ? "s" : ""}
            </span>
            <span className="sm:hidden">{pendingApprovalCount}</span>
          </GlassButton>
        )}

        <GlassBadge
          dot
          tone={statusConfig.tone}
          className={`px-2.5 py-1.5 text-[11px] font-semibold sm:px-3 sm:text-xs ${statusConfig.pillClass}`}
        >
          <span className="hidden sm:inline">{statusConfig.label}</span>
          <span className="sm:hidden">Ready</span>
        </GlassBadge>

        <NotificationBell
          notifications={notifications}
          onMarkAllRead={onMarkAllNotificationsRead}
          onClearAll={onClearNotifications}
          onSelectNotification={onSelectNotification}
        />

        <GlassButton
          type="button"
          size="sm"
          variant="soft"
          lens={false}
          onClick={onOpenSettings}
          className="hidden h-9 w-9 items-center justify-center rounded-xl border border-white/22 bg-white/[0.12] p-0 !text-[#FAF5F0] sm:inline-flex"
          aria-label="Settings"
          title="Settings"
        >
          <Settings className="h-4 w-4" />
        </GlassButton>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/[0.14] text-[#FAF5F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] backdrop-blur-md transition-colors hover:bg-white/[0.22]"
          title="Workspace Profile & Settings"
          aria-label="User avatar placeholder"
        >
          <User className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
});
