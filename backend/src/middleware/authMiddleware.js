import { findUserById, verifyAuthToken } from "../services/authService.js";

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Please log in to access your tasks and workspace.",
      });
    }

    const payload = verifyAuthToken(token);
    if (!payload?.sub) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please log in again.",
      });
    }

    const user = await findUserById(payload.sub);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Account not found. Please log in again.",
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}
