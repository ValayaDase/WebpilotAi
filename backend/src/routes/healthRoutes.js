import { Router } from "express";
import { generateText } from "../services/geminiService.js";

const router = Router();

router.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "WebPilot backend is running",
    status: "healthy",
  });
});

router.get("/ai", async (_req, res, next) => {
  try {
    const result = await generateText(
      'Reply with exactly: "WebPilot Gemini connection ready."'
    );

    res.status(200).json({
      success: true,
      model: result.model,
      reply: result.text.trim(),
    });
  } catch (error) {
    next(error);
  }
});

export default router;

