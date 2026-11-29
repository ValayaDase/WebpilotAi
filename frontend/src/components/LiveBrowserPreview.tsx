"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Pause,
  PauseCircle,
  Play,
  RefreshCw,
  Square,
  WifiOff,
  X,
} from "lucide-react";
import {
  fetchPreviewSnapshot,
  getPreviewWebSocketUrl,
  requestPreviewToken,
} from "@/lib/api";
import { GlassBadge } from "@/components/glassyui/glass-badge";
import { GlassButton } from "@/components/glassyui/glass-button";
import { GlassPanel } from "@/components/glassyui/glass-panel";
import type {
  BrowserPreviewFrame,
  BrowserPreviewState,
  ElementHighlightBox,
  PreviewWsMessage,
  Task,
} from "@/types/task";

interface LiveBrowserPreviewProps {
  task: Task;
  isStartingExecution?: boolean;
  isControlBusy?: boolean;
  onPauseTask?: (taskId: string) => Promise<void>;
  onResumeTask?: (taskId: string) => Promise<void>;
  onStopTask?: (taskId: string) => Promise<void>;
  onClose?: () => void;
}

const MAX_RECONNECT_ATTEMPTS = 8;

function isTaskActive(status: Task["status"], isStartingExecution: boolean): boolean {
  return (
    isStartingExecution ||
    status === "planning" ||
    status === "running" ||
    status === "paused" ||
    status === "pending_form_approval" ||
    status === "awaiting_approval"
  );
}

export const LiveBrowserPreview = memo(function LiveBrowserPreview({
  task,
  isStartingExecution = false,
  isControlBusy = false,
  onPauseTask,
  onResumeTask,
  onStopTask,
  onClose,
}: LiveBrowserPreviewProps) {
  const [previewState, setPreviewState] = useState<BrowserPreviewState>(
    isStartingExecution ? "launching" : "connecting"
  );
  const [pauseType, setPauseType] = useState<"user" | "hitl" | null>(null);
  const [frame, setFrame] = useState<BrowserPreviewFrame | null>(null);
  const [highlightState, setHighlightState] = useState<{
    action: string | null;
    highlights: ElementHighlightBox[];
    viewport: { width: number; height: number };
  } | null>(null);
  const [pageUrl, setPageUrl] = useState<string>("");
  const [pageTitle, setPageTitle] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>(
    "Connecting to browser preview stream..."
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [controlError, setControlError] = useState<string | null>(null);
  const [controlAction, setControlAction] = useState<
    "pause" | "resume" | "stop" | null
  >(null);
  const [frameCount, setFrameCount] = useState<number>(0);
  const [reconnectTick, setReconnectTick] = useState<number>(0);

  const reconnectAttemptRef = useRef<number>(0);
  const terminalStateRef = useRef<boolean>(false);
  const activeFlagRef = useRef<boolean>(isTaskActive(task.status, isStartingExecution));

  useEffect(() => {
    activeFlagRef.current = isTaskActive(task.status, isStartingExecution);
  }, [task.status, isStartingExecution]);

  useEffect(() => {
    let isCancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    async function connectStream() {
      let token = "";
      try {
        const tokenResponse = await requestPreviewToken(task.id);
        if (isCancelled) return;
        token = tokenResponse.token;
      } catch (err) {
        if (isCancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to authorize live browser preview.";
        setPreviewState("error");
        setErrorMessage(msg);
        return;
      }

      if (isCancelled) return;

      const wsUrl = getPreviewWebSocketUrl(task.id, token);
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        if (isCancelled) return;
        reconnectAttemptRef.current = 0;
        setErrorMessage(null);
      };

      ws.onmessage = (event) => {
        if (isCancelled) return;
        try {
          const payload = JSON.parse(String(event.data)) as PreviewWsMessage;

          if (payload.type === "status") {
            setPreviewState(payload.state);
            setPauseType(
              payload.state === "paused" ? payload.pauseType ?? null : null
            );
            if (payload.url) setPageUrl(payload.url);
            if (payload.title) setPageTitle(payload.title);
            if (payload.message) setStatusMessage(payload.message);

            if (
              payload.state === "completed" ||
              payload.state === "stopped" ||
              payload.state === "failed"
            ) {
              terminalStateRef.current = true;
              setHighlightState(null);
            } else if (payload.state === "paused") {
              terminalStateRef.current = false;
              setErrorMessage(null);
              setHighlightState(null);
            } else if (
              payload.state === "launching" ||
              payload.state === "streaming"
            ) {
              terminalStateRef.current = false;
              setErrorMessage(null);
            }
          } else if (payload.type === "frame") {
            setFrame(payload.frame);
            setFrameCount((count) => count + 1);
            if (payload.url) setPageUrl(payload.url);
            if (payload.title) setPageTitle(payload.title);
            setPreviewState(payload.state);
            setErrorMessage(null);
            if (payload.state === "streaming") {
              setPauseType(null);
            }

            if (
              payload.state === "completed" ||
              payload.state === "stopped" ||
              payload.state === "failed"
            ) {
              terminalStateRef.current = true;
              setHighlightState(null);
            }
          } else if (payload.type === "highlight") {
            if (payload.highlights.length > 0) {
              setHighlightState({
                action: payload.action,
                highlights: payload.highlights,
                viewport: payload.viewport,
              });
            } else {
              setHighlightState(null);
            }
          }
        } catch {
          // Ignore malformed JSON messages
        }
      };

      ws.onerror = () => {
        if (isCancelled) return;
        if (!terminalStateRef.current) {
          setErrorMessage("Live preview connection encountered an error.");
        }
      };

      ws.onclose = async () => {
        if (isCancelled) return;

        // If task already reached a terminal state, preserve the final frame cleanly
        if (terminalStateRef.current) {
          return;
        }

        // Try fallback snapshot retrieval in case the task finished just as the WS dropped
        try {
          const snap = await fetchPreviewSnapshot(task.id, token);
          if (isCancelled) return;
          if (snap.frame) {
            setFrame(snap.frame);
          }
          if (snap.url) setPageUrl(snap.url);
          if (snap.title) setPageTitle(snap.title);
          if (snap.pauseType !== undefined) {
            setPauseType(snap.pauseType ?? null);
          }
          if (
            snap.state === "completed" ||
            snap.state === "stopped" ||
            snap.state === "failed"
          ) {
            terminalStateRef.current = true;
            setPreviewState(snap.state);
            setStatusMessage(snap.message);
            setHighlightState(null);
            return;
          }
        } catch {
          // Continue to reconnect logic if task is still active
        }

        if (!activeFlagRef.current) {
          setPreviewState("disconnected");
          setStatusMessage("Preview stream disconnected.");
          return;
        }

        const attempt = reconnectAttemptRef.current;
        if (attempt < MAX_RECONNECT_ATTEMPTS) {
          reconnectAttemptRef.current = attempt + 1;
          const delayMs = Math.min(1000 * 2 ** attempt, 5000);
          setPreviewState("reconnecting");
          setStatusMessage(
            `Preview connection dropped. Reconnecting (${attempt + 1}/${MAX_RECONNECT_ATTEMPTS})...`
          );
          reconnectTimer = setTimeout(() => {
            if (!isCancelled) {
              setReconnectTick((n) => n + 1);
            }
          }, delayMs);
        } else {
          setPreviewState("disconnected");
          setErrorMessage(
            "Unable to keep the live preview stream connected. Click Reconnect to try again."
          );
        }
      };
    }

    void connectStream();

    return () => {
      isCancelled = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [task.id, reconnectTick]);

  const handleManualReconnect = () => {
    terminalStateRef.current = false;
    reconnectAttemptRef.current = 0;
    setErrorMessage(null);
    setPreviewState("connecting");
    setStatusMessage("Reconnecting to live browser stream...");
    setReconnectTick((n) => n + 1);
  };

  const runHeaderControl = async (
    action: "pause" | "resume" | "stop",
    handler?: (taskId: string) => Promise<void>
  ) => {
    if (!handler || isControlBusy || controlAction !== null) return;
    setControlAction(action);
    setControlError(null);
    try {
      await handler(task.id);
    } catch (err) {
      setControlError(
        err instanceof Error ? err.message : `Unable to ${action} task.`
      );
    } finally {
      setControlAction(null);
    }
  };

  const isTerminalTaskStatus =
    task.status === "completed" ||
    task.status === "stopped" ||
    task.status === "failed";

  const isHitlPaused =
    task.status === "pending_form_approval" ||
    task.status === "awaiting_approval" ||
    (!isTerminalTaskStatus &&
      task.status !== "paused" &&
      task.status !== "running" &&
      previewState === "paused" &&
      pauseType === "hitl");

  const isUserPaused =
    !isHitlPaused &&
    (task.status === "paused" ||
      (!isTerminalTaskStatus &&
        task.status !== "running" &&
        previewState === "paused" &&
        pauseType === "user"));

  const effectiveState: BrowserPreviewState =
    isHitlPaused || isUserPaused
      ? "paused"
      : task.status === "stopped"
        ? "stopped"
        : previewState;

  const canPause =
    (task.status === "running" || task.status === "planning") &&
    Boolean(onPauseTask);
  const canResume = task.status === "paused" && Boolean(onResumeTask);
  const canStop =
    (task.status === "running" ||
      task.status === "planning" ||
      task.status === "paused" ||
      task.status === "pending_form_approval" ||
      task.status === "awaiting_approval") &&
    Boolean(onStopTask);
  const controlsDisabled = isControlBusy || controlAction !== null;

  const badgeConfig: Record<
    BrowserPreviewState,
    { label: string; className: string; dotClass: string }
  > = {
    idle: {
      label: "Idle",
      className: "border-white/24 bg-white/[0.12] text-[#E5D3C3]",
      dotClass: "bg-amber-300/75",
    },
    connecting: {
      label: "Connecting",
      className: "border-amber-400/45 bg-amber-500/20 text-amber-100",
      dotClass: "bg-amber-400 animate-pulse",
    },
    launching: {
      label: "Starting Browser",
      className: "border-amber-400/45 bg-amber-500/20 text-amber-100",
      dotClass: "bg-amber-400 animate-pulse",
    },
    streaming: {
      label: "Live Stream",
      className: "border-emerald-400/45 bg-emerald-500/20 text-emerald-100",
      dotClass: "bg-emerald-400 animate-pulse",
    },
    paused: {
      label: "Paused (HITL)",
      className: "border-orange-400/45 bg-orange-500/20 text-orange-100",
      dotClass: "bg-orange-400",
    },
    reconnecting: {
      label: "Reconnecting",
      className: "border-amber-400/45 bg-amber-500/20 text-amber-100",
      dotClass: "bg-amber-400 animate-pulse",
    },
    completed: {
      label: "Final State",
      className: "border-sky-400/40 bg-sky-500/20 text-sky-100",
      dotClass: "bg-sky-400",
    },
    stopped: {
      label: "Stopped",
      className: "border-white/25 bg-white/[0.12] text-[#FAF5F0]",
      dotClass: "bg-stone-300",
    },
    failed: {
      label: "Session Ended",
      className: "border-red-400/40 bg-red-500/20 text-red-100",
      dotClass: "bg-red-400",
    },
    disconnected: {
      label: "Disconnected",
      className: "border-red-400/40 bg-red-500/20 text-red-100",
      dotClass: "bg-red-400",
    },
    error: {
      label: "Stream Error",
      className: "border-red-400/40 bg-red-500/20 text-red-100",
      dotClass: "bg-red-400",
    },
  };

  const badge =
    effectiveState === "paused" && isUserPaused
      ? {
          label: "Paused by User",
          className: "border-amber-400/45 bg-amber-500/20 text-amber-100",
          dotClass: "bg-amber-400",
        }
      : badgeConfig[effectiveState] ?? badgeConfig.idle;
  const latestLog =
    task.logs && task.logs.length > 0
      ? task.logs[task.logs.length - 1]?.message
      : null;

  const vpWidth = highlightState?.viewport.width || frame?.width || 1280;
  const vpHeight = highlightState?.viewport.height || frame?.height || 800;
  const isHeightConstrained = vpWidth / vpHeight < 16 / 10;

  return (
    <GlassPanel
      variant="panel"
      preset="standard"
      lens={false}
      aria-label="Live browser preview"
      className="overflow-hidden rounded-2xl border border-white/22 bg-[#160A07]/50 p-0 text-[#FAF5F0] shadow-[0_22px_50px_-14px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-md"
    >
      {/* Top Browser Chrome Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-white/[0.06] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300/60" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/35" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[#FAF5F0]">
                Live Browser Preview
              </h3>
              <GlassBadge
                dot
                tone={
                  effectiveState === "streaming" || effectiveState === "completed"
                    ? "green"
                    : effectiveState === "paused" || effectiveState === "reconnecting"
                    ? "orange"
                    : effectiveState === "error" || effectiveState === "disconnected"
                    ? "red"
                    : "neutral"
                }
                className={`text-[11px] font-semibold ${badge.className}`}
              >
                <span>{badge.label}</span>
              </GlassBadge>
            </div>
            <p className="truncate text-xs text-[#DFCBB8]">{task.instruction}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canPause && (
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              disabled={controlsDisabled}
              onClick={() => void runHeaderControl("pause", onPauseTask)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold !text-amber-100"
            >
              {controlAction === "pause" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
              <span>{controlAction === "pause" ? "Pausing..." : "Pause"}</span>
            </GlassButton>
          )}

          {canResume && (
            <GlassButton
              type="button"
              size="sm"
              variant="prominent"
              lens={false}
              disabled={controlsDisabled}
              onClick={() => void runHeaderControl("resume", onResumeTask)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white"
            >
              {controlAction === "resume" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>
                {controlAction === "resume" ? "Resuming..." : "Resume"}
              </span>
            </GlassButton>
          )}

          {canStop && (
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              disabled={controlsDisabled}
              onClick={() => void runHeaderControl("stop", onStopTask)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/45 bg-red-500/20 px-2.5 py-1.5 text-xs font-semibold !text-red-100"
            >
              {controlAction === "stop" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3 w-3 fill-current" />
              )}
              <span>{controlAction === "stop" ? "Stopping..." : "Stop"}</span>
            </GlassButton>
          )}

          {(effectiveState === "disconnected" ||
            effectiveState === "error" ||
            effectiveState === "reconnecting") && (
            <GlassButton
              type="button"
              size="sm"
              variant="soft"
              lens={false}
              onClick={handleManualReconnect}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/22 bg-white/[0.1] px-2.5 py-1.5 text-xs font-medium !text-[#FAF5F0]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reconnect</span>
            </GlassButton>
          )}

          {onClose && (
            <GlassButton
              type="button"
              size="sm"
              variant="ghost"
              lens={false}
              onClick={onClose}
              aria-label="Hide browser preview"
              title="Hide browser preview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/[0.08] p-0 !text-[#FAF5F0] hover:bg-white/[0.16]"
            >
              <X className="h-4 w-4" />
            </GlassButton>
          )}
        </div>
      </div>

      {/* Address & Metadata Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-black/25 px-4 py-2 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/18 bg-black/35 px-3 py-1.5">
          <Globe className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="truncate font-mono text-[11px] font-medium text-[#FAF5F0]">
            {pageUrl || "about:blank"}
          </span>
          {pageTitle && (
            <span className="hidden truncate border-l border-white/15 pl-2 text-[11px] text-[#DFCBB8] sm:inline">
              {pageTitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-[#DFCBB8]">
          {highlightState && highlightState.highlights.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-100">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span className="max-w-[180px] truncate">
                {highlightState.highlights[0].label}
              </span>
            </span>
          )}
          {frame && (
            <span className="font-mono">
              {frame.width}×{frame.height} · {frameCount} frames
            </span>
          )}
        </div>
      </div>

      {/* Control Error Strip */}
      {controlError && (
        <div className="flex items-center justify-between gap-2 border-b border-red-400/35 bg-red-950/60 px-4 py-2 text-xs text-red-100">
          <span>{controlError}</span>
          <button
            type="button"
            onClick={() => setControlError(null)}
            className="text-red-200 hover:text-white"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* User Pause Indicator Strip */}
      {isUserPaused && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/35 bg-amber-950/55 px-4 py-2 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <PauseCircle className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Execution paused by user. Your live Playwright browser session is preserved.
            </span>
          </div>
          {onResumeTask && (
            <GlassButton
              type="button"
              size="sm"
              variant="prominent"
              lens={false}
              disabled={controlsDisabled}
              onClick={() => void runHeaderControl("resume", onResumeTask)}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-white"
            >
              {controlAction === "resume" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Play className="h-3 w-3" />
              )}
              <span>Resume</span>
            </GlassButton>
          )}
        </div>
      )}

      {/* HITL Pause Indicator Strip */}
      {isHitlPaused && (
        <div className="flex items-center gap-2 border-b border-orange-400/35 bg-orange-950/55 px-4 py-2 text-xs text-orange-100">
          <PauseCircle className="h-4 w-4 shrink-0 text-orange-300" />
          <span>
            Browser paused at sensitive action for your approval. Approve or
            reject below to continue in this exact session.
          </span>
        </div>
      )}

      {/* Viewport */}
      <div className="relative flex aspect-[16/10] w-full items-center justify-center bg-black/30">
        {frame ? (
          <div
            className={`relative overflow-hidden bg-white ${
              isHeightConstrained ? "h-full" : "w-full"
            }`}
            style={{ aspectRatio: `${vpWidth} / ${vpHeight}` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`data:${frame.mimeType};base64,${frame.data}`}
              alt={pageTitle || "Live Chromium browser viewport"}
              className="h-full w-full object-fill"
            />
            {highlightState && highlightState.highlights.length > 0 && (
              <div
                aria-hidden="true"
                data-testid="live-preview-highlight-layer"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                {highlightState.highlights.map((box, index) => {
                  const leftPct = Math.max(
                    0,
                    Math.min(100, (box.x / vpWidth) * 100)
                  );
                  const topPct = Math.max(
                    0,
                    Math.min(100, (box.y / vpHeight) * 100)
                  );
                  const widthPct = Math.max(
                    0.8,
                    Math.min(100 - leftPct, (box.width / vpWidth) * 100)
                  );
                  const heightPct = Math.max(
                    0.8,
                    Math.min(100 - topPct, (box.height / vpHeight) * 100)
                  );
                  const centerX = leftPct + widthPct / 2;
                  const centerY = topPct + heightPct / 2;
                  const labelAbove = topPct > 9;
                  const alignRight = leftPct > 68;
                  const isPrimary = index === 0;

                  return (
                    <div key={`${box.target}-${index}`}>
                      <div
                        data-highlight-target={box.target}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          width: `${widthPct}%`,
                          height: `${heightPct}%`,
                          boxShadow: isPrimary
                            ? "0 0 0 9999px rgba(24, 18, 12, 0.14), 0 0 18px rgba(245, 158, 11, 0.55)"
                            : "0 0 12px rgba(245, 158, 11, 0.45)",
                        }}
                        className="wp-target-lock absolute rounded-[5px] border border-amber-400/90 bg-amber-300/15 backdrop-brightness-105 transition-all duration-300 ease-out"
                      >
                        <div className="absolute inset-0 overflow-hidden rounded-[4px]">
                          <div className="wp-scan-beam h-1/2 w-full bg-gradient-to-b from-transparent via-amber-200/45 to-transparent" />
                        </div>

                        <span className="absolute -left-0.5 -top-0.5 h-2 w-2 rounded-tl-[3px] border-l-2 border-t-2 border-amber-300 drop-shadow-[0_0_4px_rgba(251,191,36,0.9)]" />
                        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-tr-[3px] border-r-2 border-t-2 border-amber-300 drop-shadow-[0_0_4px_rgba(251,191,36,0.9)]" />
                        <span className="absolute -bottom-0.5 -left-0.5 h-2 w-2 rounded-bl-[3px] border-b-2 border-l-2 border-amber-300 drop-shadow-[0_0_4px_rgba(251,191,36,0.9)]" />
                        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-br-[3px] border-b-2 border-r-2 border-amber-300 drop-shadow-[0_0_4px_rgba(251,191,36,0.9)]" />

                        <div
                          className={`absolute inline-flex max-w-[260px] items-center gap-1.5 rounded-md border border-amber-400/60 bg-[#1F1712]/95 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-100 shadow-md backdrop-blur-xs ${
                            labelAbove ? "-top-6" : "top-full mt-1"
                          } ${alignRight ? "right-0" : "left-0"}`}
                        >
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400 animate-ping" />
                          <span className="truncate">{box.label}</span>
                          <span className="shrink-0 rounded bg-amber-400/20 px-1 text-[9px] text-amber-300">
                            #{box.target}
                          </span>
                        </div>
                      </div>

                      {isPrimary && (
                        <div
                          style={{
                            left: `${centerX}%`,
                            top: `${centerY}%`,
                          }}
                          className="absolute transition-all duration-300 ease-out"
                        >
                          <span className="wp-sonar-ring absolute left-0 top-0 h-7 w-7 rounded-full border-2 border-amber-400/80 bg-amber-300/15" />
                          <span className="wp-cursor-press relative block drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">
                            <svg
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path
                                d="M5 3L19 10.5L12.5 12.8L9.8 19.2L5 3Z"
                                fill="#F59E0B"
                                stroke="#FFFBEB"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="flex max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
            {effectiveState === "error" || effectiveState === "disconnected" ? (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-red-400/40 bg-red-500/20 text-red-200">
                  <WifiOff className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-[#FAF5F0]">
                  {errorMessage || statusMessage}
                </p>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="prominent"
                  lens={false}
                  onClick={handleManualReconnect}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Stream</span>
                </GlassButton>
              </>
            ) : effectiveState === "completed" ||
              effectiveState === "stopped" ||
              effectiveState === "failed" ? (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/[0.1] text-amber-200">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-[#FAF5F0]">
                  No cached browser frame available for this past run.
                </p>
                <p className="text-xs text-[#DFCBB8]">
                  Submit &amp; Run a new task to stream the live Chromium viewport.
                </p>
              </>
            ) : (
              <>
                <Loader2 className="h-7 w-7 animate-spin text-amber-300" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[#FAF5F0]">
                    {statusMessage}
                  </p>
                  <p className="text-xs text-[#DFCBB8]">
                    Connecting directly to the agent&apos;s Chromium session...
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Disconnected / Reconnecting overlay when a previous frame is already visible */}
        {frame &&
          (effectiveState === "reconnecting" ||
            effectiveState === "disconnected" ||
            effectiveState === "error") && (
            <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 rounded-xl border border-red-400/45 bg-[#1B0C08]/92 px-4 py-2.5 text-xs shadow-lg backdrop-blur-md">
              <div className="flex items-center gap-2 text-red-100">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-300" />
                <span>{errorMessage || statusMessage}</span>
              </div>
              <GlassButton
                type="button"
                size="sm"
                variant="prominent"
                lens={false}
                onClick={handleManualReconnect}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Reconnect</span>
              </GlassButton>
            </div>
          )}
      </div>

      {/* Live Status / Latest Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 bg-black/25 px-4 py-2.5 text-xs font-medium text-[#DFCBB8]">
        <span className="truncate font-mono text-[11px]">
          {latestLog || statusMessage}
        </span>
        {frame && (
          <span className="shrink-0 font-mono text-[11px]">
            Updated {new Date(frame.timestamp).toLocaleTimeString()}
          </span>
        )}
      </div>
    </GlassPanel>
  );
});

