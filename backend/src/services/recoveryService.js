function sleep(ms, signal) {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    const abortErr = new Error("Operation aborted.");
    abortErr.name = "AbortError";
    return Promise.reject(abortErr);
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error("Operation aborted.");
      abortErr.name = "AbortError";
      reject(abortErr);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function parseRetryDelaySeconds(message = "") {
  const match = message.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  return match ? Number(match[1]) : null;
}

/**
 * Classifies an error into a recovery category and extracts a clean message.
 * @param {unknown} error
 */
export function classifyError(error) {
  if (
    typeof error === "object" &&
    error !== null &&
    (error.name === "AbortError" || error?.cause?.name === "AbortError")
  ) {
    return {
      category: "ABORTED",
      status: 499,
      retryable: false,
      retryDelayMs: null,
      cleanMessage: "Operation aborted.",
    };
  }

  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number(error.status)
      : 500;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : String(error ?? "Unknown error");

  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    const retrySeconds = parseRetryDelaySeconds(rawMessage);
    return {
      category: "RATE_LIMIT",
      status: 429,
      retryable: retrySeconds !== null && retrySeconds <= 5,
      retryDelayMs: retrySeconds ? retrySeconds * 1000 : null,
      cleanMessage:
        "Gemini API quota or rate limit exceeded. Please wait before retrying or switch GEMINI_MODEL / project API key in backend/.env.",
    };
  }

  const isNetworkOrServerTransient =
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed|network/i.test(rawMessage);

  if (isNetworkOrServerTransient) {
    return {
      category: "TRANSIENT",
      status: status >= 500 ? status : 503,
      retryable: true,
      retryDelayMs: null,
      cleanMessage: rawMessage,
    };
  }

  return {
    category: status >= 400 && status < 500 ? "CLIENT_ERROR" : "UNKNOWN",
    status: Number.isFinite(status) && status >= 400 ? status : 500,
    retryable: false,
    retryDelayMs: null,
    cleanMessage: rawMessage,
  };
}

/**
 * Retries transient async operations with exponential backoff.
 * Fails fast on non-retryable client/quota errors or aborts with a clean message.
 *
 * @template T
 * @param {() => Promise<T>} operation
 * @param {{ maxRetries?: number, baseDelayMs?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<T>}
 */
export async function withRetry(operation, options = {}) {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const signal = options.signal;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (signal?.aborted) {
      const abortErr = new Error("Operation aborted.");
      abortErr.name = "AbortError";
      throw abortErr;
    }

    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (signal?.aborted || error?.name === "AbortError") {
        const abortErr = new Error("Operation aborted.");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      const info = classifyError(error);

      if (!info.retryable || attempt === maxRetries) {
        const cleanError = new Error(info.cleanMessage);
        cleanError.status = info.status;
        cleanError.category = info.category;
        throw cleanError;
      }

      const waitMs = info.retryDelayMs ?? baseDelayMs * (attempt + 1);
      await sleep(waitMs, signal);
    }
  }

  throw lastError;
}

