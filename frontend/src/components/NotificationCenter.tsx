"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCheck,
  CheckCircle2,
  PauseCircle,
  Play,
  PlayCircle,
  ShieldAlert,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { GlassBadge } from "@/components/glassyui/glass-badge";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import type { AppNotification, NotificationType } from "@/types/task";

const NOTIFICATION_STYLES: Record<
  NotificationType,
  {
    badgeLabel: string;
    badgeClass: string;
    borderClass: string;
    iconColor: string;
    Icon: typeof CheckCircle2;
  }
> = {
  running: {
    badgeLabel: "Running",
    badgeClass: "border-indigo-400/40 bg-indigo-500/20 text-indigo-100",
    borderClass: "border-indigo-400/40",
    iconColor: "text-indigo-300",
    Icon: Play,
  },
  completed: {
    badgeLabel: "Completed",
    badgeClass: "border-emerald-400/40 bg-emerald-500/20 text-emerald-100",
    borderClass: "border-emerald-400/40",
    iconColor: "text-emerald-300",
    Icon: CheckCircle2,
  },
  failed: {
    badgeLabel: "Failed",
    badgeClass: "border-red-400/40 bg-red-500/20 text-red-100",
    borderClass: "border-red-400/40",
    iconColor: "text-red-300",
    Icon: AlertCircle,
  },
  approval_required: {
    badgeLabel: "Approval Required",
    badgeClass: "border-orange-400/45 bg-orange-500/25 text-orange-100",
    borderClass: "border-orange-400/45",
    iconColor: "text-orange-300",
    Icon: ShieldAlert,
  },
  paused: {
    badgeLabel: "Paused",
    badgeClass: "border-amber-400/45 bg-amber-500/20 text-amber-100",
    borderClass: "border-amber-400/45",
    iconColor: "text-amber-300",
    Icon: PauseCircle,
  },
  resumed: {
    badgeLabel: "Resumed",
    badgeClass: "border-sky-400/40 bg-sky-500/20 text-sky-100",
    borderClass: "border-sky-400/40",
    iconColor: "text-sky-300",
    Icon: PlayCircle,
  },
  stopped: {
    badgeLabel: "Stopped",
    badgeClass: "border-stone-400/35 bg-stone-500/20 text-stone-100",
    borderClass: "border-stone-400/35",
    iconColor: "text-stone-300",
    Icon: Square,
  },
};

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

interface NotificationBellProps {
  notifications: AppNotification[];
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onSelectNotification: (notification: AppNotification) => void;
}

export const NotificationBell = memo(function NotificationBell({
  notifications,
  onMarkAllRead,
  onClearAll,
  onSelectNotification,
}: NotificationBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  return (
    <div className="relative" ref={containerRef}>
      <GlassButton
        type="button"
        size="sm"
        variant="soft"
        lens={false}
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/22 bg-white/[0.12] p-0 !text-[#FAF5F0]"
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Task Notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-semibold text-white shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </GlassButton>

      {isOpen && (
        <GlassPanel
          role="dialog"
          aria-label="Task notifications"
          variant="panel"
          elevation="raised"
          preset="prominent"
          lens={false}
          className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-white/25 bg-[#1B0C08]/88 p-0 text-[#FAF5F0] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-white/15 bg-white/[0.06] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#FAF5F0]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <GlassBadge
                  tone="orange"
                  className="bg-amber-500/20 text-[11px] font-semibold text-amber-100"
                >
                  {unreadCount} new
                </GlassBadge>
              )}
            </div>

            <div className="flex items-center gap-2">
              {notifications.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#DFCBB8] hover:bg-white/[0.1] hover:text-white"
                    title="Mark all as read"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Read all</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#DFCBB8] hover:bg-red-500/20 hover:text-red-200"
                    title="Clear notifications"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#DFCBB8]">
                No notifications yet. Task completions, failures, pauses,
                resumes, and approvals will appear here.
              </div>
            ) : (
              <ul className="divide-y divide-white/12">
                {notifications.map((item) => {
                  const cfg = NOTIFICATION_STYLES[item.type];
                  const Icon = cfg.Icon;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectNotification(item);
                          setIsOpen(false);
                        }}
                        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.08] ${
                          item.read ? "bg-transparent" : "bg-white/[0.05]"
                        }`}
                      >
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.badgeClass}`}
                            >
                              {cfg.badgeLabel}
                            </span>
                            <span className="text-[10px] font-mono text-[#DFCBB8]">
                              {formatTime(item.timestamp)}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#FAF5F0]">
                            {item.title}
                          </p>
                          <p className="line-clamp-2 text-[11px] text-[#DFCBB8]">
                            {item.instruction}
                          </p>
                          <p className="font-mono text-[10px] text-amber-300/90">
                            {item.taskId}
                          </p>
                        </div>
                        {!item.read && (
                          <span
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400"
                            aria-label="Unread"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </GlassPanel>
      )}
    </div>
  );
});

interface NotificationToastStackProps {
  toasts: AppNotification[];
  onDismiss: (id: string) => void;
  onSelect: (notification: AppNotification) => void;
}

export const NotificationToastStack = memo(function NotificationToastStack({
  toasts,
  onDismiss,
  onSelect,
}: NotificationToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Live task notifications"
      className="fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 sm:w-96"
    >
      {toasts.map((toast) => {
        const cfg = NOTIFICATION_STYLES[toast.type];
        const Icon = cfg.Icon;
        return (
          <GlassPanel
            key={toast.id}
            role="status"
            variant="card"
            elevation="raised"
            preset="prominent"
            lens={false}
            className={`flex items-start gap-3 rounded-2xl border bg-[#1B0C08]/88 p-3.5 text-[#FAF5F0] shadow-[0_20px_50px_-14px_rgba(0,0,0,0.75)] backdrop-blur-xl ${cfg.borderClass}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} />
            <button
              type="button"
              onClick={() => onSelect(toast)}
              className="min-w-0 flex-1 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.badgeClass}`}
                >
                  {cfg.badgeLabel}
                </span>
                <span className="font-mono text-[10px] text-[#DFCBB8]">
                  {formatTime(toast.timestamp)}
                </span>
              </div>
              <p className="mt-1 text-xs font-semibold text-[#FAF5F0]">
                {toast.title}
              </p>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#DFCBB8]">
                {toast.instruction}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-[#DFCBB8] hover:bg-white/[0.12] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </GlassPanel>
        );
      })}
    </div>
  );
});
