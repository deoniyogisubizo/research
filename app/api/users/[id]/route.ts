// Update a user: role, active state, password, name (admin only).

import { NextResponse } from "next/server";
import { z } from "zod";
import { getActor, hasRole, requestMeta } from "@/lib/server/session";
import { connectDB } from "@/lib/db";
import User, { ROLES } from "@/models/User";
import { writeAudit } from "@/lib/audit";
import { PASSCODE_HINT, isValidPasscode } from "@/lib/passcode";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  fullName: z.string().trim().min(2).optional(),
  passcode: z.string().refine(isValidPasscode, `Passcode must be ${PASSCODE_HINT}.`).optional(),
  unlock: z.boolean().optional(),
});

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin"])) {
    return NextResponse.json({ error: "Only admins can change users" }, { status: 403 });
  }
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  await connectDB();
  const user = await User.findById(params.id);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  const changes: { path: string; from: unknown; to: unknown }[] = [];
  if (parsed.data.role && parsed.data.role !== user.role) {
    changes.push({ path: "role", from: user.role, to: parsed.data.role });
    user.role = parsed.data.role;
  }
  if (parsed.data.active !== undefined && parsed.data.active !== user.active) {
    changes.push({ path: "active", from: user.active, to: parsed.data.active });
    user.active = parsed.data.active;
  }
  if (parsed.data.fullName && parsed.data.fullName !== user.fullName) {
    changes.push({ path: "fullName", from: user.fullName, to: parsed.data.fullName });
    user.fullName = parsed.data.fullName;
  }
  if (parsed.data.passcode) {
    await user.setPassword(parsed.data.passcode);
    changes.push({ path: "passcode", from: "(unchanged)", to: "(reset)" });
  }
  if (parsed.data.unlock) {
    user.failedLogins = 0;
    user.lockedUntil = undefined;
    changes.push({ path: "lockedUntil", from: "locked", to: null });
  }
  await user.save();
  if (changes.length > 0) {
    await writeAudit({
      userId: actor.userId,
      username: actor.username,
      action: "user_change",
      changes,
      ...requestMeta(request),
    });
  }
  return NextResponse.json({ ok: true });
}