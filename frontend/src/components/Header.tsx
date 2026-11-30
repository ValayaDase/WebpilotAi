"use client";

import React from "react";
import {
  Menu,
  Settings,
  BellRing,
  PlusCircle,
  LogIn,
  LogOut,
  UserRound,
} from "lucide-react";
import { NotificationBell } from "./NotificationCenter";
import { WebPilotLogo } from "./WebPilotLogo";
import { AppNotification, AuthUser } from "@/types/task";

export type SystemHealthState = "checking" | "ready" | "offline";

interface HeaderProps {
  title: string;
  healthState: SystemHealthState;
  currentUser?: AuthUser | null;
  onOpenLogin?: () => void;
  onLogout?: () => void;
  pendingApprovalCount?: number;
  onReviewApprovals?: () => void;
  onQuickCreateTask?: () => void;
  showCreateButton?: boolean;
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
  currentUser = null,
  onOpenLogin,
  onLogout,
  pendingApprovalCount = 0,
  onReviewApprovals,
  onQuickCreateTask,
  showCreateButton = false,
  notifications = [],
  onMarkAllNotificationsRead,
  onClearNotifications,
  onSelectNotification,
  onOpenMobileMenu,
  onOpenSettings,
}: HeaderProps) {
  const isAuthenticated = Boolean(currentUser);
  const statusStyles =
    healthState === "ready"
      ? {
          pill: "bg-[#EAF2E8] text-[#285A34] border-[#C1D8BD]",
          dot: "bg-[#3C8D4E]",
          label: "Assistant Ready",
        }
      : healthState === "checking"
        ? {
            pill: "bg-[#F8ECDC] text-[#7D4B24] border-[#E3C6A4]",
            dot: "bg-[#C28448]",
            label: "Connecting...",
          }
        : {
            pill: "bg-[#FBE5E2] text-[#9A2F26] border-[#E8B3AC]",
            dot: "bg-[#C84336]",
            label: "Offline",
          };

  return (
    <header className="sticky top-0 z-30 px-4 sm:px-6 pt-3 pb-1">
      <div className="wp-surface mx-auto flex max-w-[1440px] items-center justify-between gap-3 rounded-full border border-[#E6D5C1] bg-[#FDFBF8] px-4 sm:px-6 py-2.5 shadow-sm">
        {/* Left: Mobile Drawer Trigger + Section Heading */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-full bg-[#F3E8D9] text-[#4A2B18] border border-[#E0CBB2] hover:bg-[#EAD8C2] transition-colors cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>

          <WebPilotLogo size={34} variant="badge" className="hidden sm:inline-flex" />

          <div className="min-w-0">
            <h1 className="text-[16px] sm:text-[18px] font-bold tracking-tight text-[#2D1A10] truncate">
              {title}
            </h1>
          </div>
        </div>

        {/* Right: Quick Create, Approval Pill, Connection Status, Bell, Settings, Auth */}
        <div className="flex items-center gap-2 shrink-0">
          {showCreateButton && onQuickCreateTask && (
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={onQuickCreateTask}
              title={isAuthenticated ? "Create Task" : "Sign in to create tasks"}
              className="wp-btn-brown hidden md:inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-4 py-2 text-[12.5px] font-semibold text-[#FDFBF8] shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Create Task
            </button>
          )}

          {isAuthenticated && pendingApprovalCount > 0 && onReviewApprovals && (
            <button
              type="button"
              onClick={onReviewApprovals}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#F9DFC3] to-[#F3CA9E] border border-[#DEAA76] px-3.5 py-1.5 text-[12px] font-semibold text-[#6B3113] shadow-sm hover:brightness-98 transition-all cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5 wp-animate-bell text-[#8E3C16]" />
              <span>
                {pendingApprovalCount} Waiting for You
              </span>
            </button>
          )}

          <div
            className={`hidden sm:inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-semibold ${statusStyles.pill}`}
          >
            <span className="relative flex h-2.5 w-2.5 items-center justify-center">
              {healthState === "ready" && (
                <span className="wp-animate-beacon absolute inline-flex h-full w-full rounded-full bg-[#3C8D4E]" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${statusStyles.dot}`}
              />
            </span>
            {statusStyles.label}
          </div>

          {isAuthenticated && (
            <NotificationBell
              notifications={notifications}
              onMarkAllRead={onMarkAllNotificationsRead ?? (() => {})}
              onClearAll={onClearNotifications ?? (() => {})}
              onSelectNotification={onSelectNotification ?? (() => {})}
            />
          )}

          <button
            type="button"
            disabled={!isAuthenticated}
            onClick={onOpenSettings}
            aria-label="Open settings"
            title={isAuthenticated ? "Settings" : "Sign in to open settings"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4E9DA] text-[#58351F] border border-[#E0CBB2] hover:bg-[#EAD8C2] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Settings className="h-4 w-4 transition-transform duration-300 hover:rotate-45" />
          </button>

          {isAuthenticated && currentUser ? (
            <div className="flex items-center gap-1.5 rounded-full border border-[#DEC9B1] bg-[#F6EDE1] pl-2.5 pr-1 py-1">
              <UserRound className="h-3.5 w-3.5 text-[#7A4B2A]" />
              <span className="hidden sm:inline max-w-[110px] truncate text-[12px] font-bold text-[#2D1A10]">
                {currentUser.name}
              </span>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="inline-flex items-center gap-1 rounded-full bg-[#4A2B18] px-2.5 py-1 text-[11px] font-semibold text-[#FDFBF8] hover:bg-[#643A22] transition-colors cursor-pointer"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Logout</span>
                </button>
              )}
            </div>
          ) : (
            onOpenLogin && (
              <button
                type="button"
                onClick={onOpenLogin}
                className="wp-btn-brown inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#7B492A] to-[#58321C] px-4 py-2 text-[12.5px] font-bold text-[#FDFBF8] shadow-sm cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Login</span>
              </button>
            )
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
