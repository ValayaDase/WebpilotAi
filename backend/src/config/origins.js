const DEFAULT_FRONTEND_ORIGIN = "http://localhost:3000";

/**
 * Normalizes a frontend origin string (strips paths, queries, hashes, and trailing slashes).
 */
export function normalizeOrigin(rawValue) {
  if (typeof rawValue !== "string") return "";
  const trimmed = rawValue.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin.toLowerCase();
    }
  } catch {
    // Fall back to string normalization for wildcard or host strings
  }

  return trimmed.replace(/\/+$/, "").toLowerCase();
}

/**
 * Parses FRONTEND_URL (supports single origin or comma-separated list) into normalized origins.
 */
export function getAllowedFrontendOrigins(rawEnv = process.env.FRONTEND_URL) {
  const rawList = String(rawEnv ?? "")
    .split(",")
    .map((entry) => normalizeOrigin(entry))
    .filter(Boolean);

  return rawList.length > 0 ? [...new Set(rawList)] : [DEFAULT_FRONTEND_ORIGIN];
}

/**
 * Checks whether a request Origin header matches any configured allowed frontend origin.
 */
export function isAllowedFrontendOrigin(origin, allowedOrigins = getAllowedFrontendOrigins()) {
  if (!origin) return true;
  const normalizedRequest = normalizeOrigin(origin);
  if (!normalizedRequest) return false;

  const list = Array.isArray(allowedOrigins)
    ? allowedOrigins.map((entry) => normalizeOrigin(entry)).filter(Boolean)
    : getAllowedFrontendOrigins(allowedOrigins);

  return list.includes(normalizedRequest);
}
