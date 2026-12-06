// Users: admin (manage users, export, delete), clerk (create and edit
// records), viewer (read, de-identified export only).

import { model, models, Schema } from "mongoose";
import bcrypt from "bcryptjs";

export const ROLES = ["admin", "clerk", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

const UserSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    fullName: { type: String, required: true, trim: true },
    role: { type: String, enum: ROLES, default: "clerk" },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

UserSchema.methods.setPassword = async function (plain: string): Promise<void> {
  this.passwordHash = await bcrypt.hash(plain, 12);
};

UserSchema.methods.verifyPassword = async function (plain: string): Promise<boolean> {
  return bcrypt.compare(plain, this.passwordHash);
};

UserSchema.methods.isLocked = function (): boolean {
  return Boolean(this.lockedUntil && this.lockedUntil.getTime() > Date.now());
};

const User = models.User ?? model("User", UserSchema);

export default User;