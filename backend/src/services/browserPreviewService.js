import crypto from "node:crypto";
import WebSocket, { WebSocketServer } from "ws";
import { isAllowedFrontendOrigin } from "../config/origins.js";

const SESSION_RETENTION_MS = 15 * 60_000;
const MAX_CACHED_SESSIONS = 20;
const MIN_FRAME_INTERVAL_MS = 110;
const TARGET_SYNC_INTERVAL_MS = 1400;

const SENSITIVE_URL_PARAM_PATTERN =
  /^(access_token|id_token|refresh_token|token|code|password|pass|secret|api_key|apikey|auth|authorization|session|sid|cookie|jwt)$/i;

const previewSessions = new Map();

/**
 * Redacts sensitive query/fragment parameters from URLs before broadcasting to the UI.
 */
export function sanitizePreviewUrl(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    return "";
  }
  const trimmed = rawUrl.trim();
  if (trimmed === "about:blank") {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_URL_PARAM_PATTERN.test(key)) {
        parsed.searchParams.set(key, "[redacted]");
      }
    }
    if (parsed.hash && SENSITIVE_URL_PARAM_PATTERN.test(parsed.hash.slice(1).split("=")[0] ?? "")) {
      parsed.hash = "#[redacted]";
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function getOrCreateSession(taskId) {
  let session = previewSessions.get(taskId);
  if (!session) {
    session = {
      taskId,
      sessionId: crypto.randomUUID(),
      token: crypto.randomBytes(24).toString("hex"),
      tokenIssuedAt: Date.now(),
      cdpPort: null,
      cdpWs: null,
      cdpCmdId: 1,
      attachedTargetId: null,
      state: "idle",
      pauseType: null,
      url: "",
      title: "",
      reason: null,
      message: "Waiting for browser session...",
      lastFrame: null,
      activeHighlight: null,
      lastFrameSentAt: 0,
      subscribers: new Set(),
      reconnectTimer: null,
      targetSyncTimer: null,
      cleanupTimer: null,
      isConnectingCdp: false,
      ended: false,
    };
    previewSessions.set(taskId, session);
    enforceSessionLimit();
  }
  return session;
}

function enforceSessionLimit() {
  if (previewSessions.size <= MAX_CACHED_SESSIONS) {
    return;
  }

  for (const [id, sess] of previewSessions.entries()) {
    if (previewSessions.size <= MAX_CACHED_SESSIONS) {
      break;
    }
    if (sess.ended && sess.subscribers.size === 0) {
      previewSessions.delete(id);
    }
  }
}

function buildStatusPayload(session) {
  return {
    type: "status",
    taskId: session.taskId,
    sessionId: session.sessionId,
    state: session.state,
    pauseType: session.pauseType ?? null,
    url: session.url,
    title: session.title,
    reason: session.reason,
    message: session.message,
    timestamp: new Date().toISOString(),
  };
}

function broadcastJson(session, payload) {
  const serialized = JSON.stringify(payload);
  for (const ws of session.subscribers) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function clearTimers(session) {
  if (session.reconnectTimer) {
    clearTimeout(session.reconnectTimer);
    session.reconnectTimer = null;
  }
  if (session.targetSyncTimer) {
    clearInterval(session.targetSyncTimer);
    session.targetSyncTimer = null;
  }
  if (session.cleanupTimer) {
    clearTimeout(session.cleanupTimer);
    session.cleanupTimer = null;
  }
}

function closeCdpSocket(session) {
  if (session.cdpWs) {
    try {
      session.cdpWs.removeAllListeners();
      if (
        session.cdpWs.readyState === WebSocket.OPEN ||
        session.cdpWs.readyState === WebSocket.CONNECTING
      ) {
        session.cdpWs.close();
      }
    } catch {
      // Ignore cleanup errors
    }
    session.cdpWs = null;
  }
  session.attachedTargetId = null;
  session.isConnectingCdp = false;
}

function sendCdpCommand(session, method, params = {}) {
  return new Promise((resolve, reject) => {
    const cdpWs = session.cdpWs;
    if (!cdpWs || cdpWs.readyState !== WebSocket.OPEN) {
      reject(new Error("CDP connection is not open."));
      return;
    }

    const id = session.cdpCmdId++;
    const timeout = setTimeout(() => {
      cdpWs.off("message", onMessage);
      reject(new Error(`CDP command ${method} timed out.`));
    }, 3000);

    const onMessage = (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.id === id) {
          clearTimeout(timeout);
          cdpWs.off("message", onMessage);
          if (msg.error) {
            reject(new Error(msg.error.message || `CDP ${method} failed.`));
          } else {
            resolve(msg.result ?? {});
          }
        }
      } catch {
        // Ignore non-JSON frames
      }
    };

    cdpWs.on("message", onMessage);
    cdpWs.send(JSON.stringify({ id, method, params }));
  });
}

async function fetchCdpPageTargets(cdpPort) {
  if (!cdpPort) return [];
  try {
    const response = await fetch(`http://127.0.0.1:${cdpPort}/json/list`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return [];
    const targets = await response.json();
    return Array.isArray(targets)
      ? targets.filter((t) => t?.type === "page" && t?.webSocketDebuggerUrl)
      : [];
  } catch {
    return [];
  }
}

function pickBestTarget(targets, preferredUrl = "", currentTargetId = null) {
  if (!targets.length) return null;

  if (preferredUrl) {
    const exactMatch = targets.find((t) => t.url === preferredUrl);
    if (exactMatch) return exactMatch;

    const cleanPreferred = preferredUrl.replace(/\/+$/, "");
    const normalizedMatch = targets.find(
      (t) => String(t.url || "").replace(/\/+$/, "") === cleanPreferred
    );
    if (normalizedMatch) return normalizedMatch;
  }

  if (currentTargetId) {
    const existing = targets.find((t) => t.id === currentTargetId);
    if (existing) return existing;
  }

  return targets[0];
}

function updateAndBroadcastFrame(session, base64Data, metadata = {}, force = false) {
  if (!base64Data) return;
  const now = Date.now();
  if (!force && now - session.lastFrameSentAt < MIN_FRAME_INTERVAL_MS) {
    return;
  }

  session.lastFrameSentAt = now;
  const frame = {
    mimeType: "image/jpeg",
    data: base64Data,
    width: metadata.deviceWidth ?? session.lastFrame?.width ?? 1280,
    height: metadata.deviceHeight ?? session.lastFrame?.height ?? 800,
    timestamp: new Date(now).toISOString(),
  };
  session.lastFrame = frame;

  broadcastJson(session, {
    type: "frame",
    taskId: session.taskId,
    sessionId: session.sessionId,
    url: session.url,
    title: session.title,
    state: session.state,
    frame,
  });
}

async function captureSeedScreenshot(session) {
  try {
    const res = await sendCdpCommand(session, "Page.captureScreenshot", {
      format: "jpeg",
      quality: 75,
    });
    if (res?.data) {
      updateAndBroadcastFrame(session, res.data, {}, true);
    }
  } catch {
    // Non-fatal if page is transitioning during seed capture
  }
}

async function attachToTarget(session, target) {
  if (!target?.webSocketDebuggerUrl || session.ended) {
    return false;
  }

  if (
    session.attachedTargetId === target.id &&
    session.cdpWs?.readyState === WebSocket.OPEN
  ) {
    session.url = sanitizePreviewUrl(target.url || session.url);
    session.title = target.title || session.title;
    return true;
  }

  session.isConnectingCdp = true;
  closeCdpSocket(session);

  return new Promise((resolve) => {
    const cdpWs = new WebSocket(target.webSocketDebuggerUrl);
    session.cdpWs = cdpWs;
    session.attachedTargetId = target.id;
    session.url = sanitizePreviewUrl(target.url || "");
    session.title = target.title || "";

    let settled = false;
    const finish = (ok) => {
      if (!settled) {
        settled = true;
        session.isConnectingCdp = false;
        resolve(ok);
      }
    };

    const connectTimeout = setTimeout(() => {
      closeCdpSocket(session);
      finish(false);
    }, 3000);

    cdpWs.on("open", async () => {
      clearTimeout(connectTimeout);
      if (session.ended || session.cdpWs !== cdpWs) {
        closeCdpSocket(session);
        finish(false);
        return;
      }

      try {
        await sendCdpCommand(session, "Page.enable");
        await sendCdpCommand(session, "Page.startScreencast", {
          format: "jpeg",
          quality: 70,
          maxWidth: 1280,
          maxHeight: 800,
          everyNthFrame: 2,
        });

        if (session.state === "launching") {
          session.state = "streaming";
          session.message = "Live Chromium stream active.";
        }
        broadcastJson(session, buildStatusPayload(session));
        void captureSeedScreenshot(session);
        finish(true);
      } catch {
        closeCdpSocket(session);
        finish(false);
      }
    });

    cdpWs.on("message", (raw) => {
      if (session.cdpWs !== cdpWs || session.ended) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.method === "Page.screencastFrame" && msg.params) {
          const { data, metadata, sessionId } = msg.params;
          if (cdpWs.readyState === WebSocket.OPEN && sessionId !== undefined) {
            cdpWs.send(
              JSON.stringify({
                id: session.cdpCmdId++,
                method: "Page.screencastFrameAck",
                params: { sessionId },
              })
            );
          }
          updateAndBroadcastFrame(session, data, metadata, false);
        } else if (msg.method === "Page.frameNavigated" && msg.params?.frame?.parentId === undefined) {
          const frameUrl = msg.params.frame.url;
          if (frameUrl) {
            session.url = sanitizePreviewUrl(frameUrl);
            broadcastJson(session, buildStatusPayload(session));
          }
        }
      } catch {
        // Ignore malformed CDP payloads
      }
    });

    cdpWs.on("close", () => {
      clearTimeout(connectTimeout);
      if (session.cdpWs === cdpWs) {
        session.cdpWs = null;
        session.attachedTargetId = null;
        session.isConnectingCdp = false;

        if (!session.ended && session.cdpPort) {
          scheduleCdpReconnect(session);
        }
      }
      finish(false);
    });

    cdpWs.on("error", () => {
      clearTimeout(connectTimeout);
      finish(false);
    });
  });
}

function scheduleCdpReconnect(session) {
  if (session.reconnectTimer || session.ended || !session.cdpPort) {
    return;
  }
  session.reconnectTimer = setTimeout(async () => {
    session.reconnectTimer = null;
    if (session.ended || !session.cdpPort) return;
    await ensureStreamingStarted(session.taskId, session.cdpPort, session.url);
  }, 800);
  session.reconnectTimer.unref?.();
}

function startTargetSyncLoop(session) {
  if (session.targetSyncTimer) {
    clearInterval(session.targetSyncTimer);
  }
  session.targetSyncTimer = setInterval(async () => {
    if (session.ended || !session.cdpPort || session.isConnectingCdp) {
      return;
    }
    const targets = await fetchCdpPageTargets(session.cdpPort);
    if (!targets.length) return;

    const current = targets.find((t) => t.id === session.attachedTargetId);
    if (!current) {
      const next = pickBestTarget(targets, session.url, null);
      if (next) {
        await attachToTarget(session, next);
      }
    } else {
      const nextUrl = sanitizePreviewUrl(current.url || "");
      const nextTitle = current.title || "";
      if (nextUrl !== session.url || nextTitle !== session.title) {
        session.url = nextUrl;
        session.title = nextTitle;
        broadcastJson(session, buildStatusPayload(session));
      }
    }
  }, TARGET_SYNC_INTERVAL_MS);
  session.targetSyncTimer.unref?.();
}

/**
 * Issues (or returns existing active) task-scoped preview stream token.
 */
export function issuePreviewToken(taskId) {
  const session = getOrCreateSession(taskId);
  if (session.ended) {
    // Keep lastFrame/state if viewing a completed session, but ensure valid token
    session.tokenIssuedAt = Date.now();
  }
  return {
    taskId: session.taskId,
    sessionId: session.sessionId,
    token: session.token,
    state: session.state,
  };
}

/**
 * Validates that a client token belongs to the requested taskId.
 */
export function validatePreviewToken(taskId, token) {
  if (typeof taskId !== "string" || typeof token !== "string" || !taskId || !token) {
    return false;
  }
  const session = previewSessions.get(taskId);
  if (!session || !session.token) {
    return false;
  }
  const expected = Buffer.from(session.token, "utf8");
  const actual = Buffer.from(token, "utf8");
  if (expected.length !== actual.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Marks a task preview session as launching when a new browser run begins.
 */
export function preparePreviewSession(taskId, { cdpPort = null } = {}) {
  if (!taskId) return null;
  const session = getOrCreateSession(taskId);
  clearTimers(session);
  closeCdpSocket(session);

  session.sessionId = crypto.randomUUID();
  session.cdpPort = cdpPort;
  session.ended = false;
  session.state = "launching";
  session.pauseType = null;
  session.reason = null;
  session.url = "";
  session.title = "";
  session.lastFrame = null;
  session.activeHighlight = null;
  session.message = "Launching Chromium browser...";

  broadcastJson(session, buildStatusPayload(session));
  return session;
}

/**
 * Attaches CDP Page.startScreencast to the existing Playwright Chromium browser.
 */
export async function ensureStreamingStarted(taskId, cdpPort, preferredUrl = "") {
  if (!taskId || !cdpPort) return false;
  const session = getOrCreateSession(taskId);
  session.cdpPort = cdpPort;
  session.ended = false;

  if (session.cdpWs?.readyState === WebSocket.OPEN) {
    return true;
  }
  if (session.isConnectingCdp) {
    return false;
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (session.ended) return false;
    const targets = await fetchCdpPageTargets(cdpPort);
    const target = pickBestTarget(targets, preferredUrl, session.attachedTargetId);
    if (target) {
      const ok = await attachToTarget(session, target);
      if (ok) {
        startTargetSyncLoop(session);
        return true;
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  return false;
}

/**
 * Updates active tab target and metadata when the agent navigates or switches tabs.
 */
export async function syncPreviewTarget(taskId, preferredUrl = "") {
  if (!taskId) return;
  const session = previewSessions.get(taskId);
  if (!session || session.ended || !session.cdpPort) return;

  const targets = await fetchCdpPageTargets(session.cdpPort);
  if (!targets.length) return;

  const best = pickBestTarget(targets, preferredUrl, session.attachedTargetId);
  if (best && best.id !== session.attachedTargetId) {
    await attachToTarget(session, best);
  } else if (best) {
    const nextUrl = sanitizePreviewUrl(best.url || preferredUrl || session.url);
    const nextTitle = best.title || session.title;
    if (nextUrl !== session.url || nextTitle !== session.title) {
      session.url = nextUrl;
      session.title = nextTitle;
      broadcastJson(session, buildStatusPayload(session));
    }
  }
}

/**
 * Marks the preview as paused during HITL approval or user-requested Pause
 * while keeping the live browser stream open.
 */
export async function markPreviewPaused(
  taskId,
  { reason = "", url = "", pauseType = "hitl" } = {}
) {
  if (!taskId) return;
  const session = previewSessions.get(taskId);
  if (!session) return;

  session.state = "paused";
  session.pauseType = pauseType;
  session.activeHighlight = null;
  session.reason =
    reason ||
    (pauseType === "user"
      ? "Task paused by user."
      : "Waiting for human approval.");
  session.message =
    pauseType === "user"
      ? "Execution paused by user. Click Resume to continue."
      : "Paused for Human-in-the-Loop approval.";
  if (url) {
    session.url = sanitizePreviewUrl(url);
  }

  await captureSeedScreenshot(session);
  broadcastJson(session, buildStatusPayload(session));
  broadcastJson(session, {
    type: "highlight",
    taskId: session.taskId,
    sessionId: session.sessionId,
    action: null,
    highlights: [],
    viewport: { width: 1280, height: 800 },
  });
}

/**
 * Resumes streaming state when user grants HITL approval or clicks Resume on the same browser session.
 */
export async function markPreviewResuming(taskId, cdpPort) {
  if (!taskId) return;
  const session = getOrCreateSession(taskId);
  session.ended = false;
  if (cdpPort) {
    session.cdpPort = cdpPort;
  }
  session.state = "streaming";
  session.pauseType = null;
  session.reason = null;
  session.message = "Resuming execution in existing browser session...";

  broadcastJson(session, buildStatusPayload(session));

  if (session.cdpPort) {
    await ensureStreamingStarted(taskId, session.cdpPort, session.url);
  }
}

/**
 * Broadcasts visual element highlight boxes for the active target before an interaction.
 */
export function setPreviewHighlight(
  taskId,
  { action = null, highlights = [], viewport = { width: 1280, height: 800 } } = {}
) {
  if (!taskId) return;
  const session = previewSessions.get(taskId);
  if (!session || session.ended) return;

  const payload = {
    type: "highlight",
    taskId: session.taskId,
    sessionId: session.sessionId,
    action,
    highlights,
    viewport,
  };
  session.activeHighlight = highlights.length > 0 ? payload : null;
  broadcastJson(session, payload);
}

/**
 * Clears active target highlight after the interaction completes.
 */
export function clearPreviewHighlight(taskId) {
  if (!taskId) return;
  const session = previewSessions.get(taskId);
  if (!session) return;
  session.activeHighlight = null;
  broadcastJson(session, {
    type: "highlight",
    taskId: session.taskId,
    sessionId: session.sessionId,
    action: null,
    highlights: [],
    viewport: { width: 1280, height: 800 },
  });
}

/**
 * Captures the final browser frame before Chromium closes and releases CDP resources.
 */
export async function finalizePreviewSession(
  taskId,
  { finalStatus = "completed", errorMessage = null } = {}
) {
  if (!taskId) return;
  const session = previewSessions.get(taskId);
  if (!session) return;

  if (session.cdpWs?.readyState === WebSocket.OPEN) {
    await captureSeedScreenshot(session);
  }

  session.ended = true;
  session.cdpPort = null;
  session.activeHighlight = null;
  session.pauseType = null;
  clearTimers(session);
  closeCdpSocket(session);

  session.state =
    finalStatus === "completed"
      ? "completed"
      : finalStatus === "stopped"
      ? "stopped"
      : "failed";
  session.reason = errorMessage || null;
  session.message =
    finalStatus === "completed"
      ? "Execution completed. Showing final browser state."
      : finalStatus === "stopped"
      ? "Task stopped by user."
      : errorMessage || "Browser session ended.";

  broadcastJson(session, {
    type: "highlight",
    taskId: session.taskId,
    sessionId: session.sessionId,
    action: null,
    highlights: [],
    viewport: { width: 1280, height: 800 },
  });
  broadcastJson(session, buildStatusPayload(session));
  if (session.lastFrame) {
    broadcastJson(session, {
      type: "frame",
      taskId: session.taskId,
      sessionId: session.sessionId,
      url: session.url,
      title: session.title,
      state: session.state,
      frame: session.lastFrame,
    });
  }

  session.cleanupTimer = setTimeout(() => {
    const current = previewSessions.get(taskId);
    if (current && current.ended && current.subscribers.size === 0) {
      previewSessions.delete(taskId);
    }
  }, SESSION_RETENTION_MS);
  session.cleanupTimer.unref?.();
}

/**
 * Returns the latest cached preview snapshot and status for fallback HTTP retrieval.
 */
export function getPreviewSnapshot(taskId) {
  const session = previewSessions.get(taskId);
  if (!session) {
    return null;
  }
  return {
    taskId: session.taskId,
    sessionId: session.sessionId,
    state: session.state,
    url: session.url,
    title: session.title,
    reason: session.reason,
    message: session.message,
    frame: session.lastFrame,
  };
}

function registerSubscriber(taskId, ws) {
  const session = previewSessions.get(taskId);
  if (!session) {
    ws.close(4004, "Preview session not found");
    return;
  }

  session.subscribers.add(ws);
  ws.isAlive = true;

  ws.send(JSON.stringify(buildStatusPayload(session)));
  if (session.activeHighlight) {
    ws.send(JSON.stringify(session.activeHighlight));
  }
  if (session.lastFrame) {
    ws.send(
      JSON.stringify({
        type: "frame",
        taskId: session.taskId,
        sessionId: session.sessionId,
        url: session.url,
        title: session.title,
        state: session.state,
        frame: session.lastFrame,
      })
    );
  }

  // Enforce strictly read-only preview streaming: reject inbound control messages
  ws.on("message", () => {
    ws.close(1008, "Preview stream is strictly read-only.");
  });

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("close", () => {
    session.subscribers.delete(ws);
  });
}

/**
 * Attaches the read-only, origin-checked, token-authenticated WebSocket preview endpoint
 * to the Express HTTP server at /ws/preview.
 */
export function attachBrowserPreviewWebSocket(
  httpServer,
  { allowedOrigin, allowedOrigins } = {}
) {
  const configuredOrigins = allowedOrigins ?? allowedOrigin;
  const wss = new WebSocketServer({ noServer: true });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25_000);
  heartbeat.unref?.();

  wss.on("close", () => {
    clearInterval(heartbeat);
  });

  httpServer.on("upgrade", (req, socket, head) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || "", `http://${req.headers.host || "localhost"}`);
    } catch {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }

    if (parsedUrl.pathname !== "/ws/preview") {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (origin && !isAllowedFrontendOrigin(origin, configuredOrigins)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    const taskId = parsedUrl.searchParams.get("taskId") || "";
    const token = parsedUrl.searchParams.get("token") || "";

    if (!validatePreviewToken(taskId, token)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      registerSubscriber(taskId, ws);
    });
  });

  return wss;
}

