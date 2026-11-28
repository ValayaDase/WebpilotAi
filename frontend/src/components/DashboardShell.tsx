"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Construction } from "lucide-react";
import { checkBackendHealth, fetchTasks, submitTask } from "@/lib/api";
import type { CreateTaskPayload, Task } from "@/types/task";
import { FeatureCards } from "./FeatureCards";
import { Header, type SystemHealthState } from "./Header";
import { RecentTasks } from "./RecentTasks";
import { NAV_ITEMS, Sidebar, type NavItemId } from "./Sidebar";
import { TaskInputCard } from "./TaskInputCard";
import { WelcomeSection } from "./WelcomeSection";

const PLACEHOLDER_DESCRIPTIONS: Partial<Record<NavItemId, string>> = {
  "browser-activity":
    "Live browser session streaming, page snapshots, and DOM action logs will appear here once Playwright MCP and Browser Controller are integrated.",
  reports:
    "Structured extraction summaries, execution metrics, and exportable reports will be available in an upcoming release.",
  settings:
    "Agent preferences, model configuration, and browser execution policies will be configurable here in a future phase.",
};

export function DashboardShell() {
  const [activeNav, setActiveNav] = useState<NavItemId>("dashboard");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [healthState, setHealthState] = useState<SystemHealthState>("checking");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoadingTasks, setIsLoadingTasks] = useState(true);

  const loadTasks = useCallback(async () => {
    setIsLoadingTasks(true);
    try {
      const response = await fetchTasks();
      setTasks(response.tasks);
    } catch {
      // Keep existing tasks if backend is temporarily unreachable
    } finally {
      setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function initializeDashboard() {
      const [healthResult, tasksResult] = await Promise.allSettled([
        checkBackendHealth(),
        fetchTasks(),
      ]);

      if (isCancelled) {
        return;
      }

      if (
        healthResult.status === "fulfilled" &&
        healthResult.value.success &&
        healthResult.value.status === "healthy"
      ) {
        setHealthState("ready");
      } else {
        setHealthState("offline");
      }

      if (tasksResult.status === "fulfilled") {
        setTasks(tasksResult.value.tasks);
      }

      setIsLoadingTasks(false);
    }

    void initializeDashboard();

    return () => {
      isCancelled = true;
    };
  }, []);

  const handleTaskSubmit = async (payload: CreateTaskPayload) => {
    const response = await submitTask(payload);
    setTasks((prev) => [response.task, ...prev]);
    setHealthState("ready");
  };

  const activeNavItem =
    NAV_ITEMS.find((item) => item.id === activeNav) ?? NAV_ITEMS[0];
  const placeholderCopy = PLACEHOLDER_DESCRIPTIONS[activeNav];

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#30251F]">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      <div
        className={`flex min-h-screen flex-col transition-all duration-200 ${
          isSidebarCollapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        <Header
          title={activeNavItem.label}
          healthState={healthState}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenSettings={() => setActiveNav("settings")}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-8 sm:px-6 lg:px-8">
          {placeholderCopy ? (
            <section className="rounded-2xl border border-[#E8DED3] bg-white p-8 shadow-xs">
              <div className="flex max-w-xl flex-col items-start gap-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1EBE4] text-[#493629]">
                  <Construction className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold text-[#2B211B]">
                    {activeNavItem.label}
                  </h2>
                  <p className="text-sm leading-relaxed text-[#81746A]">
                    {placeholderCopy}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("dashboard")}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#493629] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Return to Dashboard</span>
                </button>
              </div>
            </section>
          ) : activeNav === "task-history" ? (
            <>
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold tracking-tight text-[#2B211B]">
                    Task History
                  </h2>
                  <p className="text-sm text-[#81746A]">
                    Review submitted natural-language instructions and their
                    status.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveNav("new-task")}
                  className="rounded-xl bg-[#493629] px-4 py-2 text-sm font-medium text-[#FAF8F5] transition-colors hover:bg-[#2B211B]"
                >
                  New Task
                </button>
              </div>
              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                onRefresh={loadTasks}
              />
            </>
          ) : (
            <>
              <WelcomeSection />
              <TaskInputCard onSubmitTask={handleTaskSubmit} />
              <FeatureCards />
              <RecentTasks
                tasks={tasks}
                isLoading={isLoadingTasks}
                onRefresh={loadTasks}
              />
            </>
          )}
        </main>
      </div>
    </div>
  );
}

