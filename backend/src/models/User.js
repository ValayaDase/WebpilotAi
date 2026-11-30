import mongoose from "mongoose";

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
  },
  {
    timestamps: true,
  }
);

userSchema.set("toJSON", {
  transform(_doc, ret) {
    return {
      id: ret.userId,
      name: ret.name,
      email: ret.email,
      createdAt: ret.createdAt,
    };
  },
});

const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;
