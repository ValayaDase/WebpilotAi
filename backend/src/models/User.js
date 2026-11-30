import mongoose from "mongoose";

const savedDocumentSchema = new mongoose.Schema(
  {
    docId: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, default: "application/pdf" },
    sizeBytes: { type: Number, default: 0 },
    filePath: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userProfileSchema = new mongoose.Schema(
  {
    fullName: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    location: { type: String, default: "", trim: true },
    age: { type: String, default: "", trim: true },
    professionalLink: { type: String, default: "", trim: true },
    portfolioOrResumeUrl: { type: String, default: "", trim: true },
    experienceSummary: { type: String, default: "", trim: true },
    resumeDocument: { type: savedDocumentSchema, default: null },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    profile: {
      type: userProfileSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
  }
);

export function sanitizeUserProfile(profile = {}) {
  const safe = profile && typeof profile === "object" ? profile : {};
  const doc = safe.resumeDocument;
  return {
    fullName: safe.fullName || "",
    email: safe.email || "",
    phone: safe.phone || "",
    address: safe.address || "",
    location: safe.location || safe.address || "",
    age: safe.age || "",
    professionalLink: safe.professionalLink || safe.portfolioOrResumeUrl || "",
    portfolioOrResumeUrl:
      safe.portfolioOrResumeUrl || safe.professionalLink || "",
    experienceSummary: safe.experienceSummary || "",
    resumeDocument: doc?.docId
      ? {
          docId: doc.docId,
          originalName: doc.originalName,
          mimeType: doc.mimeType || "application/pdf",
          sizeBytes: doc.sizeBytes || 0,
          uploadedAt: doc.uploadedAt,
        }
      : null,
  };
}

userSchema.set("toJSON", {
  transform(_doc, ret) {
    return {
      id: ret.userId,
      name: ret.name,
      email: ret.email,
      profile: sanitizeUserProfile(ret.profile),
      createdAt: ret.createdAt,
    };
  },
});

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
