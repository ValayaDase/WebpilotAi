"use client";

import React from "react";
import {
  LayoutDashboard,
  Globe,
  CalendarClock,
  History,
  Settings,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
} from "lucide-react";
import { WebPilotLogo } from "./WebPilotLogo";

export type NavItemId =
  | "dashboard"
  | "tasks"
  | "scheduled-tasks"
  | "activity-history"
  | "settings";

interface SidebarProps {
  activeNav: NavItemId;
  onSelectNav: (id: NavItemId) => void;
  isAuthenticated?: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  activeCount?: number;
  pendingApprovalCount?: number;
}

export const NAV_ITEMS: Array<{
  id: NavItemId;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "dashboard",
    label: "Dashboard",
    sublabel: "Stats & overview",
    icon: LayoutDashboard,
  },
  {
    id: "tasks",
    label: "Tasks",
    sublabel: "Run & live browser",
    icon: Globe,
  },
  {
    id: "scheduled-tasks",
    label: "Weekly Jobs",
    sublabel: "Auto-run routines",
    icon: CalendarClock,
  },
  {
    id: "activity-history",
    label: "History",
    sublabel: "Past activity logs",
    icon: History,
  },
  {
    id: "settings",
    label: "Settings",
    sublabel: "Your preferences",
    icon: Settings,
  },
];

export function Sidebar({
  activeNav,
  onSelectNav,
  isAuthenticated = true,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
  activeCount = 0,
  pendingApprovalCount = 0,
}: SidebarProps) {
  const renderSidebarContent = (collapsed: boolean) => (
    <div
      className={`wp-sidebar-brown flex h-full flex-col justify-between bg-gradient-to-b from-[#2D1A10] via-[#3E2416] to-[#4F2F1D] ${
        collapsed ? "px-2.5 py-5" : "px-3.5 py-5"
      } text-[#FAF4EC] shadow-xl select-none rounded-r-3xl lg:rounded-3xl`}
    >
      <div>
        {/* Brand Row */}
        <div
          className={`flex ${
            collapsed
              ? "flex-col items-center gap-2.5 pb-4"
              : "flex-row items-center justify-between px-1.5 pb-5"
          } border-b border-[#6C432A]/60`}
        >
          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "gap-3 min-w-0"
            }`}
          >
            <WebPilotLogo size={collapsed ? 40 : 44} variant="darkBadge" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[16px] font-bold tracking-tight text-[#FDFBF8]">
                  WebPilot
                </p>
                <p className="text-[11px] font-medium text-[#DEC2A4]">
                  Smart Browser Helper
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand menu" : "Collapse menu"}
              className={`hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-xl text-[#DEC2A4] hover:bg-[#5E3923] hover:text-[#FDFBF8] transition-colors cursor-pointer ${
                collapsed ? "bg-[#432717]/75 border border-[#6C432A]/50" : ""
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close menu"
              className="inline-flex lg:hidden h-8 w-8 items-center justify-center rounded-full text-[#DEC2A4] hover:bg-[#5E3923] hover:text-[#FDFBF8] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav
          aria-label="Main navigation"
          className={`mt-5 ${collapsed ? "space-y-2.5" : "space-y-2"}`}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const isLocked = !isAuthenticated && item.id !== "dashboard";
            const showTaskCount = item.id === "tasks" && activeCount > 0;
            const showApprovalDot =
              item.id === "tasks" && pendingApprovalCount > 0;

            return (
              <button
                key={item.id}
                type="button"
                disabled={isLocked}
                aria-label={item.label}
                title={
                  isLocked
                    ? "Sign in to access this section"
                    : collapsed
                      ? item.label
                      : undefined
                }
                onClick={() => {
                  if (isLocked) return;
                  onSelectNav(item.id);
                  onCloseMobile();
                }}
                className={`group relative flex items-center ${
                  collapsed
                    ? "mx-auto h-11 w-11 justify-center p-0"
                    : "w-full justify-between px-3.5 py-3 text-left"
                } rounded-2xl transition-all duration-200 ${
                  isLocked
                    ? "opacity-45 cursor-not-allowed text-[#C9A888]"
                    : isActive
                      ? "bg-gradient-to-r from-[#C88E5B] to-[#A66E3E] text-[#FDFBF8] shadow-md shadow-[#1D0F07]/40 cursor-pointer"
                      : collapsed
                        ? "bg-[#432717] text-[#DFBE9D] hover:bg-[#573420] hover:text-[#FDFBF8] cursor-pointer"
                        : "text-[#EAD4BE] hover:bg-[#573420] hover:text-[#FDFBF8] cursor-pointer"
                }`}
              >
                {collapsed ? (
                  <Icon className="h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110" />
                ) : (
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${
                        isActive
                          ? "bg-[#FDFBF8]/20 text-[#FDFBF8]"
                          : "bg-[#432717] text-[#DFBE9D] group-hover:bg-[#6A4129]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold truncate">
                        {item.label}
                      </p>
                      <p
                        className={`text-[11px] truncate ${
                          isActive ? "text-[#FFF1E0]" : "text-[#C9A888]"
                        }`}
                      >
                        {item.sublabel}
                      </p>
                    </div>
                  </div>
                )}

                {!collapsed && (showApprovalDot || showTaskCount) && (
                  <span
                    className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      showApprovalDot
                        ? "bg-[#FBE2C6] text-[#6B3113]"
                        : "bg-[#432717] text-[#F5E4D0]"
                    }`}
                  >
                    {showApprovalDot ? `${pendingApprovalCount} ask` : activeCount}
                  </span>
                )}

                {collapsed && (showApprovalDot || showTaskCount) && (
                  <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-[#F2B880] ring-2 ring-[#2D1A10]" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Safe-Mode Card */}
      <div className="mt-6">
        {collapsed ? (
          <div
            title="Safe Mode On: asks before submitting forms or paying"
            className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#432717] text-[#E6C5A2] border border-[#6C432A]/60"
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
        ) : (
          <div className="rounded-2xl bg-gradient-to-br from-[#472918] to-[#371F12] border border-[#6C432A]/70 p-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#6B3E23] text-[#FBE6CF]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-[#FAF0E4]">
                  You&apos;re in control
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#D7B99B]">
                  Always pauses and asks you before submitting a form or paying.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Curved Rail */}
      <aside
        className={`hidden lg:block shrink-0 p-3 transition-all duration-300 ${
          isCollapsed ? "w-[96px]" : "w-[274px]"
        }`}
      >
        <div className="sticky top-3 h-[calc(100vh-1.5rem)]">
          {renderSidebarContent(isCollapsed)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[#2D1A10]/45"
          />
          <aside className="relative z-10 h-full w-[274px] max-w-[85vw]">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}
    </>
  );
}

export default Sidebar;
