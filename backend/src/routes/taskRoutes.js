import { Router } from "express";
import {
  analyzeTaskInstruction,
  automateBrowserTask,
  createTask,
  extractTaskData,
  getPendingApprovals,
  getPlaywrightTools,
  getTasks,
  planTaskInstruction,
  testMcpClient,
  testPlaywrightConnection,
  testToolCalling,
  getTaskById,
  orchestrateTaskById,
  executeTaskById,
  resolveTaskApprovalById,
  pauseTaskById,
  resumeTaskById,
  stopTaskById,
  issueTaskPreviewToken,
  getTaskPreviewSnapshot,
  interpretVoiceTask,
} from "../controllers/taskController.js";

const router = Router();

router.post("/", createTask);
router.get("/", getTasks);
router.post("/understand", analyzeTaskInstruction);
router.post("/plan", planTaskInstruction);
router.post("/voice/interpret", interpretVoiceTask);
router.post("/test-tools", testToolCalling);
router.post("/test-mcp", testMcpClient);
router.get("/playwright-tools", getPlaywrightTools);
router.post("/test-playwright", testPlaywrightConnection);
router.post("/automate", automateBrowserTask);
router.post("/extract", extractTaskData);
router.get("/pending-approvals", getPendingApprovals);
router.get("/:id", getTaskById);
router.post("/:id/orchestrate", orchestrateTaskById);
router.post("/:id/execute", executeTaskById);
router.post("/:id/approval", resolveTaskApprovalById);
router.post("/:id/pause", pauseTaskById);
router.post("/:id/resume", resumeTaskById);
router.post("/:id/stop", stopTaskById);
router.post("/:id/preview-token", issueTaskPreviewToken);
router.get("/:id/preview-snapshot", getTaskPreviewSnapshot);

export default router;