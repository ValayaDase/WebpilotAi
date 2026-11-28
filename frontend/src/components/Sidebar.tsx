"use client";

import {
  CalendarClock,
  Compass,
  FileBarChart2,
  Globe,
  History,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";

export type NavItemId =
  | "dashboard"
  | "new-task"
  | "schedules"
  | "task-history"
  | "browser-activity"
  | "reports"
  | "settings";

export interface NavItem {
  id: NavItemId;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "new-task", label: "New Task", icon: PlusCircle },
  { id: "schedules", label: "Weekly Jobs", icon: CalendarClock },
  { id: "task-history", label: "Task History", icon: History },
  { id: "browser-activity", label: "Browser Activity", icon: Globe },
  { id: "reports", label: "Reports", icon: FileBarChart2 },
  { id: "settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  activeNav: NavItemId;
  onSelectNav: (id: NavItemId) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({
  activeNav,
  onSelectNav,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
}: SidebarProps) {
  const handleSelect = (id: NavItemId) => {
    onSelectNav(id);
    onCloseMobile();
  };

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#2B211B]/30 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#E8DED3] bg-[#F1EBE4] transition-all duration-200 ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${isCollapsed ? "lg:w-20" : "lg:w-64"} w-64`}
        aria-label="Primary navigation"
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-[#E8DED3] px-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#493629] text-[#FAF8F5] shadow-xs">
              <Compass className="h-5 w-5" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-[#2B211B]">
                  WebPilot AI
                </p>
                <p className="truncate text-[11px] text-[#81746A]">
                  Autonomous Agent
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-[#81746A] transition-colors hover:bg-[#E8DED3] hover:text-[#30251F] lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden rounded-lg p-1.5 text-[#81746A] transition-colors hover:bg-[#E8DED3] hover:text-[#30251F] lg:inline-flex"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isCollapsed ? "lg:justify-center lg:px-2" : ""
                } ${
                  isActive
                    ? "bg-[#C4A484]/40 text-[#493629] shadow-[inset_0_0_0_1px_rgba(150,115,84,0.25)]"
                    : "text-[#81746A] hover:bg-[#E8DED3]/70 hover:text-[#30251F]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-[#493629]" : "text-[#81746A]"
                  }`}
                />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Footer Info */}
        <div className="border-t border-[#E8DED3] p-3">
          <div
            className={`rounded-xl bg-[#FAF8F5]/80 px-3 py-2.5 text-xs text-[#81746A] ${
              isCollapsed ? "lg:px-2 lg:text-center" : ""
            }`}
          >
            {isCollapsed ? (
              <span className="font-mono text-[11px] font-medium text-[#493629]">
                v0.1
              </span>
            ) : (
              <>
                <p className="font-medium text-[#30251F]">Foundation Phase</p>
                <p className="mt-0.5 text-[11px] text-[#81746A]">
                  Core workspace ready
                </p>
              </>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

