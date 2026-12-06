// User management (admin only).

import { NextResponse } from "next/server";
import { z } from "zod";
import { getActor, hasRole, requestMeta } from "@/lib/server/session";
import { connectDB } from "@/lib/db";
import User, { ROLES } from "@/models/User";
import { writeAudit } from "@/lib/audit";
import { PASSCODE_HINT, isValidPasscode } from "@/lib/passcode";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin"])) {
    return NextResponse.json({ error: "Only admins can list users" }, { status: 403 });
  }
  await connectDB();
  const users = await User.find().sort({ createdAt: 1 }).select("-passwordHash");
  return NextResponse.json({
    users: users.map((user) => ({
      _id: String(user._id),
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      active: user.active,
      lastLoginAt: user.lastLoginAt,
      lockedUntil: user.lockedUntil,
      createdAt: user.createdAt,
    })),
  });
}

const createSchema = z.object({
  username: z.string().trim().toLowerCase().min(3),
  passcode: z.string().refine(isValidPasscode, `Passcode must be ${PASSCODE_HINT}.`),
  fullName: z.string().trim().min(2),
  role: z.enum(ROLES),
});

export async function POST(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin"])) {
    return NextResponse.json({ error: "Only admins can create users" }, { status: 403 });
  }
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  await connectDB();
  const existing = await User.findOne({ username: parsed.data.username });
  if (existing) {
    return NextResponse.json({ error: `User ${parsed.data.username} already exists` }, { status: 409 });
  }
  const user = new User({
    username: parsed.data.username,
    fullName: parsed.data.fullName,
    role: parsed.data.role,
    active: true,
  });
  await user.setPassword(parsed.data.passcode);
  await user.save();
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "user_change",
    changes: [{ path: "user", from: null, to: parsed.data.username }],
    ...requestMeta(request),
  });
  return NextResponse.json({ userId: String(user._id) }, { status: 201 });
}