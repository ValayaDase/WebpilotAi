import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import {
  getAllowedFrontendOrigins,
  isAllowedFrontendOrigin,
} from "./config/origins.js";
import healthRoutes from "./routes/healthRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import scheduleRoutes from "./routes/scheduleRoutes.js";
import { startScheduler } from "./services/schedulerService.js";
import { attachBrowserPreviewWebSocket } from "./services/browserPreviewService.js";
import { closeParallelResearchPool } from "./services/parallelResearchService.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const allowedOrigins = getAllowedFrontendOrigins();

app.use(
  cors({
    origin(origin, callback) {
      return callback(null, isAllowedFrontendOrigin(origin, allowedOrigins));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-preview-token"],
  })
);
app.use(express.json({ limit: "12mb" }));

// Core API routes
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/schedules", scheduleRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found.",
  });
});

app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload.",
    });
  }

  console.error("[Server Error]", err);
  return res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error.",
  });
});

async function startServer() {
  await connectDB();
  startScheduler();

  const server = http.createServer(app);
  attachBrowserPreviewWebSocket(server, { allowedOrigins });

  server.listen(PORT, () => {
    console.log(`[Server] WebPilot backend listening on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    void closeParallelResearchPool().finally(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

startServer();

