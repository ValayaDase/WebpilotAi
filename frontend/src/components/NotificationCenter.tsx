"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  StopCircle,
  Trash2,
  X,
} from "lucide-react";
import type { AppNotification, NotificationType } from "@/types/task";

const NOTIFICATION_STYLES: Record<
  NotificationType,
  {
    label: string;
    badgeClass: string;
    borderClass: string;
    iconColor: string;
    Icon: typeof CheckCircle2;
  }
> = {
  running: {
    label: "Working",
    badgeClass: "border-[#D8B892] bg-[#F4E6D4] text-[#6B3E23]",
    borderClass: "border-[#D8B892]",
    iconColor: "text-[#8E5731]",
    Icon: PlayCircle,
  },
  completed: {
    label: "Done",
    badgeClass: "border-[#BAD2B5] bg-[#E6EFE4] text-[#285A34]",
    borderClass: "border-[#BAD2B5]",
    iconColor: "text-[#285A34]",
    Icon: CheckCircle2,
  },
  failed: {
    label: "Issue",
    badgeClass: "border-[#E8B3AC] bg-[#FBE5E2] text-[#9A2F26]",
    borderClass: "border-[#E8B3AC]",
    iconColor: "text-[#9A2F26]",
    Icon: AlertTriangle,
  },
  approval_required: {
    label: "Needs Approval",
    badgeClass: "border-[#E0A77E] bg-[#F8DEC7] text-[#8D3816]",
    borderClass: "border-[#E0A77E]",
    iconColor: "text-[#8D3816]",
    Icon: BellRing,
  },
  paused: {
    label: "Paused",
    badgeClass: "border-[#DFB989] bg-[#FBEBD6] text-[#7A4414]",
    borderClass: "border-[#DFB989]",
    iconColor: "text-[#8A4D16]",
    Icon: PauseCircle,
  },
  resumed: {
    label: "Resumed",
    badgeClass: "border-[#D8B892] bg-[#F4E6D4] text-[#6B3E23]",
    borderClass: "border-[#D8B892]",
    iconColor: "text-[#6B3E23]",
    Icon: PlayCircle,
  },
  stopped: {
    label: "Stopped",
    badgeClass: "border-[#D6C6B6] bg-[#EDE5DD] text-[#695244]",
    borderClass: "border-[#D6C6B6]",
    iconColor: "text-[#695244]",
    Icon: StopCircle,
  },
};

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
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
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    return () => window.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={`Notifications (${unreadCount} unread)`}
        title="Notifications"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E0CBB2] bg-[#F4E9DA] text-[#58351F] hover:bg-[#EAD8C2] transition-colors cursor-pointer"
      >
        <Bell className={`h-4 w-4 ${unreadCount > 0 ? "wp-animate-bell" : ""}`} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#8E3C16] px-1 text-[10px] font-bold text-[#FDFBF8] shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          aria-label="Task notifications"
          className="wp-surface wp-animate-enter absolute right-0 z-40 mt-2.5 w-80 overflow-hidden rounded-3xl border border-[#D8BE9F] bg-[#FDFBF8] p-0 text-[#2D1A10] shadow-2xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-[#E7D5C0] bg-[#F6EDE1] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-bold text-[#2D1A10]">
                Updates
              </span>
              <span className="rounded-full bg-[#6B3E23] px-2 py-0.5 text-[10.5px] font-semibold text-[#FDFBF8]">
                {unreadCount} new
              </span>
            </div>

            {notifications.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#6B3E23] hover:bg-[#EAD8C2] cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark read</span>
                </button>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-[#8E2B22] hover:bg-[#FBE5E2] cursor-pointer"
                  title="Clear updates"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#EFE2D1]">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-[#7A5C47]">
                No updates yet. We&apos;ll notify you here when tasks finish or need your approval.
              </p>
            ) : (
              notifications.map((item) => {
                const cfg = NOTIFICATION_STYLES[item.type];
                const Icon = cfg.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectNotification(item);
                      setIsOpen(false);
                    }}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F7EFE4] cursor-pointer ${
                      item.read ? "opacity-80" : "bg-[#FAF2E7]"
                    }`}
                  >
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.badgeClass}`}
                        >
                          {cfg.label}
                        </span>
                        <span className="text-[10.5px] text-[#8A6D57]">
                          {formatTime(item.timestamp)}
                        </span>
                      </div>
                      <p className="text-[12.5px] font-bold text-[#2D1A10] truncate">
                        {item.title}
                      </p>
                      <p className="text-[12px] text-[#6F523D] line-clamp-2">
                        {item.message}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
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
      className="fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2.5 sm:w-96"
    >
      {toasts.map((toast) => {
        const cfg = NOTIFICATION_STYLES[toast.type];
        const Icon = cfg.Icon;
        return (
          <div
            key={toast.id}
            className={`wp-surface wp-animate-enter flex items-start gap-3 rounded-3xl border bg-[#FDFBF8] p-4 text-[#2D1A10] shadow-xl ${cfg.borderClass}`}
          >
            <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${cfg.iconColor}`} />
            <button
              type="button"
              onClick={() => onSelect(toast)}
              className="min-w-0 flex-1 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.badgeClass}`}
                >
                  {cfg.label}
                </span>
                <span className="text-[10.5px] text-[#8A6D57]">
                  {formatTime(toast.timestamp)}
                </span>
              </div>
              <p className="mt-1 text-[13px] font-bold text-[#2D1A10] truncate">
                {toast.title}
              </p>
              <p className="mt-0.5 text-[12px] text-[#6F523D] line-clamp-2">
                {toast.message}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-full p-1 text-[#8A6D57] hover:bg-[#EFE2D1] hover:text-[#2D1A10] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
});
