"use client";

import { BellRing, Menu, Settings, User } from "lucide-react";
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

export function Header({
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
      dotClass: "bg-emerald-600",
      pillClass: "border-[#E8DED3] bg-white text-[#493629]",
    },
    checking: {
      label: "Checking System",
      dotClass: "bg-[#C4A484]",
      pillClass: "border-[#E8DED3] bg-white text-[#81746A]",
    },
    offline: {
      label: "Backend Offline",
      dotClass: "bg-amber-600",
      pillClass: "border-amber-200 bg-amber-50/70 text-[#493629]",
    },
  }[healthState];

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E8DED3] bg-[#FAF8F5]/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="inline-flex rounded-xl border border-[#E8DED3] bg-white p-2 text-[#493629] transition-colors hover:bg-[#F1EBE4] lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <h1 className="text-lg font-semibold tracking-tight text-[#2B211B]">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-3">
        {pendingApprovalCount > 0 && (
          <button
            type="button"
            onClick={onReviewApprovals}
            className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-900 transition-colors hover:bg-orange-100"
            title="Pending form/checkout approvals require your response"
          >
            <BellRing className="h-3.5 w-3.5 text-orange-700" />
            <span>
              {pendingApprovalCount} Pending Approval
              {pendingApprovalCount > 1 ? "s" : ""}
            </span>
          </button>
        )}

        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-2xs ${statusConfig.pillClass}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${statusConfig.dotClass}`}
            aria-hidden="true"
          />
          <span>{statusConfig.label}</span>
        </div>

        <NotificationBell
          notifications={notifications}
          onMarkAllRead={onMarkAllNotificationsRead}
          onClearAll={onClearNotifications}
          onSelectNotification={onSelectNotification}
        />

        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E8DED3] bg-white text-[#81746A] transition-colors hover:border-[#C4A484] hover:text-[#493629]"
          aria-label="Settings"
          title="Settings"
        >
          <Settings className="h-4 w-4" />
        </button>

        <div
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8DED3] bg-[#F1EBE4] text-[#493629]"
          title="Workspace User"
          aria-label="User avatar placeholder"
        >
          <User className="h-4 w-4" />
        </div>
      </div>
    </header>
  );
}

