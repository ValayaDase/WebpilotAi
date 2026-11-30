import {
  authenticateUser,
  registerUser,
  updateUserProfile,
} from "../services/authService.js";
import { saveUploadedDocument } from "../services/documentService.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body ?? {};

    if (typeof name !== "string" || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: "Please enter your name (at least 2 characters).",
      });
    }

    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long.",
      });
    }

    const result = await registerUser({ name, email, password });
    return res.status(201).json({
      success: true,
      message: "Account created successfully.",
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body ?? {};

    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    if (typeof password !== "string" || password.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please enter your password.",
      });
    }

    const result = await authenticateUser({ email, password });
    return res.status(200).json({
      success: true,
      message: "Logged in successfully.",
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getMe(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user,
  });
}

export async function saveProfile(req, res, next) {
  try {
    const updatedUser = await updateUserProfile(req.user.id, req.body ?? {});
    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: "Account not found.",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Basic profile saved.",
      user: updatedUser,
    });
  } catch (error) {
    return next(error);
  }
}

export async function uploadUserDocument(req, res, next) {
  try {
    const {
      fileName,
      mimeType,
      dataBase64,
      saveToProfile = false,
    } = req.body ?? {};

    if (typeof fileName !== "string" || !fileName.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid file name.",
      });
    }

    const docRecord = await saveUploadedDocument({
      userId: req.user.id,
      fileName,
      mimeType,
      dataBase64,
    });

    let updatedUser = req.user;
    if (saveToProfile) {
      updatedUser = await updateUserProfile(req.user.id, {
        resumeDocument: docRecord,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Document uploaded safely.",
      document: {
        docId: docRecord.docId,
        originalName: docRecord.originalName,
        mimeType: docRecord.mimeType,
        sizeBytes: docRecord.sizeBytes,
        uploadedAt: docRecord.uploadedAt,
      },
      user: updatedUser,
    });
  } catch (error) {
    return next(error);
  }
}
