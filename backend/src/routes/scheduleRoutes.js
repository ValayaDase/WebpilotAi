import { Router } from "express";
import {
  createSchedule,
  getSchedules,
  patchSchedule,
  removeSchedule,
  runScheduleNow,
} from "../controllers/scheduleController.js";

const router = Router();

router.get("/", getSchedules);
router.post("/", createSchedule);
router.patch("/:id", patchSchedule);
router.delete("/:id", removeSchedule);
router.post("/:id/run-now", runScheduleNow);

export default router;

