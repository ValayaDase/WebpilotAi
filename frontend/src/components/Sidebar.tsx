"use client";

import { memo } from "react";
import {
  Activity,
  CalendarClock,
  Compass,
  LayoutDashboard,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassPanel } from "@/components/glassyui/glass-panel";

export type NavItemId =
  | "overview"
  | "new-task"
  | "my-tasks"
  | "scheduled-tasks"
  | "activity-history"
  | "settings";

export interface NavItem {
  id: NavItemId;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "new-task", label: "New Task", icon: PlusCircle },
  { id: "my-tasks", label: "My Tasks", icon: ListChecks },
  { id: "scheduled-tasks", label: "Scheduled Tasks", icon: CalendarClock },
  { id: "activity-history", label: "Activity & History", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  activeNav: NavItemId;
  onSelectNav: (id: NavItemId) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  activeCount?: number;
  pendingApprovalCount?: number;
}

export const Sidebar = memo(function Sidebar({
  activeNav,
  onSelectNav,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
  activeCount = 0,
  pendingApprovalCount = 0,
}: SidebarProps) {
  const handleSelect = (id: NavItemId) => {
    onSelectNav(id);
    onCloseMobile();
  };

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#1B0C08]/55 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-white/15 bg-[#150A07]/68 shadow-[6px_0_32px_-10px_rgba(0,0,0,0.6)] backdrop-blur-lg transition-all duration-200 ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        } ${isCollapsed ? "lg:w-20" : "lg:w-64"} w-64`}
        aria-label="Primary navigation"
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-white/15 px-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#493629] text-[#FAF8F5] shadow-sm ring-1 ring-white/25">
              <Compass className="h-5 w-5" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-[#FAF8F5]">
                  WebPilot AI
                </p>
                <p className="truncate text-[11px] font-medium text-[#EAD7C5]">
                  Autonomous Agent
                </p>
              </div>
            )}
          </div>

          <GlassButton
            type="button"
            size="sm"
            variant="ghost"
            lens={false}
            onClick={onCloseMobile}
            className="h-8 w-8 rounded-lg border border-white/20 bg-white/10 p-0 !text-[#FAF8F5] hover:bg-white/20 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </GlassButton>

          <GlassButton
            type="button"
            size="sm"
            variant="ghost"
            lens={false}
            onClick={onToggleCollapse}
            className="hidden h-8 w-8 rounded-lg border border-white/20 bg-white/10 p-0 !text-[#FAF8F5] hover:bg-white/20 lg:inline-flex"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </GlassButton>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const badge =
              item.id === "overview" && activeCount > 0
                ? activeCount
                : item.id === "my-tasks" && pendingApprovalCount > 0
                ? pendingApprovalCount
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                  isCollapsed ? "lg:justify-center lg:px-2" : ""
                } ${
                  isActive
                    ? "border border-amber-400/50 bg-white/[0.16] font-semibold text-[#FAF5F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_8px_20px_-6px_rgba(0,0,0,0.5)] backdrop-blur-md"
                    : "border border-transparent text-[#EFE0D2] hover:border-white/18 hover:bg-white/[0.09] hover:text-white"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-amber-300" : "text-[#DECAB7]"
                    }`}
                  />
                  {!isCollapsed && (
                    <span className="truncate">{item.label}</span>
                  )}
                </span>
                {!isCollapsed && badge > 0 && (
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      item.id === "my-tasks"
                        ? "border-orange-400/50 bg-orange-500/25 text-orange-100"
                        : "border-amber-400/45 bg-amber-500/20 text-amber-100"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Info */}
        <div className="border-t border-white/15 p-3">
          <GlassPanel
            variant="card"
            preset="subtle"
            lens={false}
            className={`rounded-xl border border-white/20 bg-white/12 px-3 py-2.5 text-xs text-[#FAF8F5] backdrop-blur-md ${
              isCollapsed ? "lg:px-2 lg:text-center" : ""
            }`}
          >
            {isCollapsed ? (
              <span className="font-mono text-[11px] font-semibold text-[#FAF8F5]">
                v2.0
              </span>
            ) : (
              <>
                <p className="font-semibold text-[#FAF8F5]">
                  Autonomous Runtime
                </p>
                <p className="mt-0.5 text-[11px] text-[#EAD7C5]">
                  Playwright MCP · Parallel Pool
                </p>
              </>
            )}
          </GlassPanel>
        </div>
      </aside>
    </>
  );
});
