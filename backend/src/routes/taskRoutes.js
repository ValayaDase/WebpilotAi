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
} from "../controllers/taskController.js";

const router = Router();

router.post("/", createTask);
router.get("/", getTasks);
router.post("/understand", analyzeTaskInstruction);
router.post("/plan", planTaskInstruction);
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

export default router;