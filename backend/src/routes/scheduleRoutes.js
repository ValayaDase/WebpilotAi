import { Router } from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import {
  createSchedule,
  getSchedules,
  patchSchedule,
  removeSchedule,
  runScheduleNow,
} from "../controllers/scheduleController.js";

const router = Router();

router.use(requireAuth);

router.get("/", getSchedules);
router.post("/", createSchedule);
router.patch("/:id", patchSchedule);
router.delete("/:id", removeSchedule);
router.post("/:id/run-now", runScheduleNow);

export default router;

