"use client";

import { useEffect, useRef, useState } from "react";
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
    badgeClass: "border-indigo-200 bg-indigo-50 text-indigo-900",
    borderClass: "border-indigo-200",
    iconColor: "text-indigo-700",
    Icon: Play,
  },
  completed: {
    badgeLabel: "Completed",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-900",
    borderClass: "border-emerald-200",
    iconColor: "text-emerald-700",
    Icon: CheckCircle2,
  },
  failed: {
    badgeLabel: "Failed",
    badgeClass: "border-red-200 bg-red-50 text-red-900",
    borderClass: "border-red-200",
    iconColor: "text-red-700",
    Icon: AlertCircle,
  },
  approval_required: {
    badgeLabel: "Approval Required",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-950",
    borderClass: "border-orange-300",
    iconColor: "text-orange-700",
    Icon: ShieldAlert,
  },
  paused: {
    badgeLabel: "Paused",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-950",
    borderClass: "border-amber-300",
    iconColor: "text-amber-700",
    Icon: PauseCircle,
  },
  resumed: {
    badgeLabel: "Resumed",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-900",
    borderClass: "border-sky-200",
    iconColor: "text-sky-700",
    Icon: PlayCircle,
  },
  stopped: {
    badgeLabel: "Stopped",
    badgeClass: "border-stone-300 bg-stone-100 text-stone-800",
    borderClass: "border-stone-300",
    iconColor: "text-stone-700",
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

export function NotificationBell({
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
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E8DED3] bg-white text-[#81746A] transition-colors hover:border-[#C4A484] hover:text-[#493629]"
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Task Notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#493629] px-1 text-[10px] font-semibold text-[#FAF8F5]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Task notifications"
          className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-[#E8DED3] bg-white shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[#E8DED3] bg-[#FAF8F5] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#493629]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#F1EBE4] px-2 py-0.5 text-[11px] font-medium text-[#493629]">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {notifications.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#81746A] hover:bg-[#F1EBE4] hover:text-[#493629]"
                    title="Mark all as read"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Read all</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#81746A] hover:bg-red-50 hover:text-red-700"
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
              <div className="px-4 py-8 text-center text-xs text-[#81746A]">
                No notifications yet. Task completions, failures, pauses,
                resumes, and approvals will appear here.
              </div>
            ) : (
              <ul className="divide-y divide-[#E8DED3]">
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
                        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#FAF8F5] ${
                          item.read ? "bg-white" : "bg-[#FAF8F5]/70"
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
                            <span className="text-[10px] font-mono text-[#81746A]">
                              {formatTime(item.timestamp)}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#2B211B]">
                            {item.title}
                          </p>
                          <p className="line-clamp-2 text-[11px] text-[#81746A]">
                            {item.instruction}
                          </p>
                          <p className="font-mono text-[10px] text-[#967354]">
                            {item.taskId}
                          </p>
                        </div>
                        {!item.read && (
                          <span
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#493629]"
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
        </div>
      )}
    </div>
  );
}

interface NotificationToastStackProps {
  toasts: AppNotification[];
  onDismiss: (id: string) => void;
  onSelect: (notification: AppNotification) => void;
}

export function NotificationToastStack({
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
          <div
            key={toast.id}
            role="status"
            className={`flex items-start gap-3 rounded-2xl border bg-white p-3.5 shadow-lg ${cfg.borderClass}`}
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
                <span className="font-mono text-[10px] text-[#81746A]">
                  {formatTime(toast.timestamp)}
                </span>
              </div>
              <p className="mt-1 text-xs font-semibold text-[#2B211B]">
                {toast.title}
              </p>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#81746A]">
                {toast.instruction}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-[#81746A] hover:bg-[#F1EBE4] hover:text-[#493629]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
