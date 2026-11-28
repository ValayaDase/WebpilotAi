function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
 * Fails fast on non-retryable client/quota errors with a clean message.
 *
 * @template T
 * @param {() => Promise<T>} operation
 * @param {{ maxRetries?: number, baseDelayMs?: number }} [options]
 * @returns {Promise<T>}
 */
export async function withRetry(operation, options = {}) {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 1000;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const info = classifyError(error);

      if (!info.retryable || attempt === maxRetries) {
        const cleanError = new Error(info.cleanMessage);
        cleanError.status = info.status;
        cleanError.category = info.category;
        throw cleanError;
      }

      const waitMs = info.retryDelayMs ?? baseDelayMs * (attempt + 1);
      await sleep(waitMs);
    }
  }

  throw lastError;
}

