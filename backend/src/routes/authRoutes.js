import { Router } from "express";
import {
  getMe,
  login,
  register,
  saveProfile,
  uploadUserDocument,
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/authMiddleware.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", requireAuth, getMe);
router.put("/profile", requireAuth, saveProfile);
router.post("/documents", requireAuth, uploadUserDocument);

export default router;
