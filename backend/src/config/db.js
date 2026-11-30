import mongoose from "mongoose";

/**
 * Connects to MongoDB when MONGODB_URI is configured.
 * Skips connection gracefully in local foundation mode when credentials are absent.
 */
export async function connectDB() {
  const rawUri = process.env.MONGODB_URI?.trim() ?? "";
  const mongoUri = rawUri
    .replace(/^MONGODB_URI\s*=\s*/i, "")
    .replace(/^["']|["']$/g, "")
    .trim();

  if (!mongoUri) {
    console.log(
      "[DB] MONGODB_URI is not set. Running with in-memory task store."
    );
    return false;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 15000,
    });
    console.log(`[DB] Connected to MongoDB (${mongoose.connection.host})`);
    return true;
  } catch (error) {
    console.error("[DB] MongoDB connection failed:", error.message);
    console.warn("[DB] Falling back to in-memory task store.");
    return false;
  }
}

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

