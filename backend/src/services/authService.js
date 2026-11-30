import crypto from "node:crypto";
import User, { sanitizeUserProfile } from "../models/User.js";
import { isDatabaseConnected } from "../config/db.js";

const inMemoryUsers = [];
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
    return process.env.AUTH_SECRET.trim();
  }
  const seed =
    process.env.MONGODB_URI ||
    process.env.GEMINI_API_KEY ||
    "webpilot-ai-local-dev-secret";
  return crypto.createHash("sha256").update(`webpilot:${seed}`).digest("hex");
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== "string" || !storedHash.includes(":")) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const expectedBuf = Buffer.from(keyHex, "hex");
  const actualBuf = crypto.scryptSync(String(password), salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(str) {
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64").toString("utf8");
}

export function issueAuthToken(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(data)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
  return `${data}.${sig}`;
}

export function verifyAuthToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const data = `${headerB64}.${payloadB64}`;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(data)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

  const actualBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload?.sub || typeof payload.exp !== "number" || payload.exp < nowSec) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function registerUser({ name, email, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const trimmedName = String(name).trim();
  const userId = `usr_${crypto.randomUUID()}`;
  const passwordHash = hashPassword(password);

  if (isDatabaseConnected()) {
    const existing = await User.findOne({ email: normalizedEmail }).exec();
    if (existing) {
      const err = new Error("An account with this email already exists.");
      err.status = 409;
      throw err;
    }
    const created = await User.create({
      userId,
      name: trimmedName,
      email: normalizedEmail,
      passwordHash,
      profile: {
        fullName: trimmedName,
        email: normalizedEmail,
      },
    });
    const user = created.toJSON();
    return { user, token: issueAuthToken(user) };
  }

  if (inMemoryUsers.some((u) => u.email === normalizedEmail)) {
    const err = new Error("An account with this email already exists.");
    err.status = 409;
    throw err;
  }
  const user = {
    id: userId,
    name: trimmedName,
    email: normalizedEmail,
    profile: sanitizeUserProfile({
      fullName: trimmedName,
      email: normalizedEmail,
    }),
    createdAt: new Date().toISOString(),
  };
  inMemoryUsers.push({ ...user, passwordHash });
  return { user, token: issueAuthToken(user) };
}

export async function authenticateUser({ email, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();

  if (isDatabaseConnected()) {
    const doc = await User.findOne({ email: normalizedEmail }).exec();
    if (!doc || !verifyPassword(password, doc.passwordHash)) {
      const err = new Error("Invalid email or password.");
      err.status = 401;
      throw err;
    }
    const user = doc.toJSON();
    return { user, token: issueAuthToken(user) };
  }

  const found = inMemoryUsers.find((u) => u.email === normalizedEmail);
  if (!found || !verifyPassword(password, found.passwordHash)) {
    const err = new Error("Invalid email or password.");
    err.status = 401;
    throw err;
  }
  const user = {
    id: found.id,
    name: found.name,
    email: found.email,
    profile: sanitizeUserProfile(found.profile),
    createdAt: found.createdAt,
  };
  return { user, token: issueAuthToken(user) };
}

export async function findUserById(userId) {
  if (!userId) return null;
  if (isDatabaseConnected()) {
    const doc = await User.findOne({ userId }).exec();
    return doc ? doc.toJSON() : null;
  }
  const found = inMemoryUsers.find((u) => u.id === userId);
  if (!found) return null;
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    profile: sanitizeUserProfile(found.profile),
    createdAt: found.createdAt,
  };
}

export async function getRawUserProfile(userId) {
  if (!userId) return {};
  if (isDatabaseConnected()) {
    const doc = await User.findOne({ userId }).exec();
    return doc?.profile ? doc.profile.toObject?.() ?? doc.profile : {};
  }
  const found = inMemoryUsers.find((u) => u.id === userId);
  return found?.profile ? { ...found.profile } : {};
}

export async function updateUserProfile(userId, updates = {}) {
  const allowedKeys = [
    "fullName",
    "email",
    "phone",
    "address",
    "location",
    "age",
    "professionalLink",
    "portfolioOrResumeUrl",
    "experienceSummary",
    "resumeDocument",
  ];

  const cleanUpdates = {};
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      cleanUpdates[key] =
        typeof updates[key] === "string" ? updates[key].trim() : updates[key];
    }
  }
  if (cleanUpdates.address !== undefined && cleanUpdates.location === undefined) {
    cleanUpdates.location = cleanUpdates.address;
  } else if (cleanUpdates.location !== undefined && cleanUpdates.address === undefined) {
    cleanUpdates.address = cleanUpdates.location;
  }
  if (
    cleanUpdates.professionalLink !== undefined &&
    cleanUpdates.portfolioOrResumeUrl === undefined
  ) {
    cleanUpdates.portfolioOrResumeUrl = cleanUpdates.professionalLink;
  } else if (
    cleanUpdates.portfolioOrResumeUrl !== undefined &&
    cleanUpdates.professionalLink === undefined
  ) {
    cleanUpdates.professionalLink = cleanUpdates.portfolioOrResumeUrl;
  }

  if (isDatabaseConnected()) {
    const doc = await User.findOne({ userId }).exec();
    if (!doc) return null;
    const current = doc.profile?.toObject?.() ?? doc.profile ?? {};
    doc.profile = {
      ...current,
      ...cleanUpdates,
    };
    doc.markModified("profile");
    await doc.save();
    return doc.toJSON();
  }

  const found = inMemoryUsers.find((u) => u.id === userId);
  if (!found) return null;
  found.profile = {
    ...(found.profile ?? {}),
    ...cleanUpdates,
  };
  return {
    id: found.id,
    name: found.name,
    email: found.email,
    profile: sanitizeUserProfile(found.profile),
    createdAt: found.createdAt,
  };
}
