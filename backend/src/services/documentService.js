import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
]);

function sanitizeIdSegment(raw) {
  return String(raw || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 64);
}

function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || "document.pdf"));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
  return cleaned || "document.pdf";
}

function getUserUploadDir(userId) {
  const safeUser = sanitizeIdSegment(userId);
  if (!safeUser) {
    throw new Error("Invalid user id for document storage.");
  }
  const resolved = path.resolve(UPLOADS_ROOT, safeUser);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error("Invalid upload directory path.");
  }
  return resolved;
}

export async function saveUploadedDocument({
  userId,
  fileName,
  mimeType = "application/pdf",
  dataBase64,
}) {
  if (typeof dataBase64 !== "string" || !dataBase64.trim()) {
    const err = new Error("Document content is empty.");
    err.status = 400;
    throw err;
  }

  const cleanBase64 = dataBase64.includes(",")
    ? dataBase64.split(",")[1]
    : dataBase64;
  const buffer = Buffer.from(cleanBase64, "base64");

  if (!buffer.length) {
    const err = new Error("Could not decode uploaded file.");
    err.status = 400;
    throw err;
  }
  if (buffer.length > MAX_FILE_BYTES) {
    const err = new Error("File is too large. Maximum allowed size is 5 MB.");
    err.status = 400;
    throw err;
  }

  const safeOriginal = sanitizeFileName(fileName);
  const ext = path.extname(safeOriginal).toLowerCase() || ".pdf";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    const err = new Error(
      `Unsupported file format (${ext}). Allowed: PDF, DOC, DOCX, TXT, PNG, JPG.`
    );
    err.status = 400;
    throw err;
  }

  const docId = `doc_${crypto.randomUUID()}`;
  const userDir = getUserUploadDir(userId);
  await fs.mkdir(userDir, { recursive: true });

  const diskName = `${docId}_${safeOriginal}`;
  const filePath = path.resolve(userDir, diskName);
  if (!filePath.startsWith(userDir + path.sep)) {
    throw new Error("Invalid destination path.");
  }

  await fs.writeFile(filePath, buffer);

  return {
    docId,
    originalName: safeOriginal,
    mimeType: String(mimeType || "application/pdf").slice(0, 120),
    sizeBytes: buffer.length,
    filePath,
    uploadedAt: new Date().toISOString(),
  };
}

export async function findUserDocumentPath(userId, docId) {
  const safeDocId = sanitizeIdSegment(docId);
  if (!safeDocId) return null;

  const userDir = getUserUploadDir(userId);
  try {
    const entries = await fs.readdir(userDir);
    const match = entries.find((entry) => entry.startsWith(`${safeDocId}_`));
    if (!match) return null;
    const fullPath = path.resolve(userDir, match);
    if (!fullPath.startsWith(userDir + path.sep)) return null;
    await fs.access(fullPath);
    const originalName = match.slice(safeDocId.length + 1) || match;
    return {
      docId: safeDocId,
      originalName,
      filePath: fullPath,
    };
  } catch {
    return null;
  }
}
