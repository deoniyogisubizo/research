// PATCH /api/account - update the signed-in user's own profile name and/or
// passcode. Passcode changes require the current passcode plus a confirmed new
// one; the server verifies the old bcrypt hash before saving.

import { NextResponse } from "next/server";
import { z } from "zod";
import { getActor, requestMeta } from "@/lib/server/session";
import { connectDB } from "@/lib/db";
import User from "@/models/User";
import { writeAudit } from "@/lib/audit";
import { passcodeChangeError } from "@/lib/passcode";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  currentPasscode: z.string().optional(),
  newPasscode: z.string().optional(),
  confirmPasscode: z.string().optional(),
});

export async function PATCH(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid account update." },
      { status: 400 },
    );
  }
  const { fullName, currentPasscode, newPasscode, confirmPasscode } = parsed.data;
  const wantsPasscode =
    currentPasscode !== undefined || newPasscode !== undefined || confirmPasscode !== undefined;

  if (!fullName && !wantsPasscode) {
    return NextResponse.json({ error: "There is nothing to update." }, { status: 400 });
  }

  if (wantsPasscode) {
    if (!currentPasscode || !newPasscode || !confirmPasscode) {
      return NextResponse.json(
        { error: "Enter your current passcode, the new passcode and the confirmation." },
        { status: 400 },
      );
    }
    const changeError = passcodeChangeError({
      current: currentPasscode,
      next: newPasscode,
      confirm: confirmPasscode,
    });
    if (changeError) return NextResponse.json({ error: changeError }, { status: 400 });
  }

  await connectDB();
  const user = await User.findById(actor.userId);
  if (!user) return NextResponse.json({ error: "Account not found." }, { status: 404 });
  if (!user.active) {
    return NextResponse.json({ error: "This account is inactive." }, { status: 403 });
  }

  const changes: { path: string; from: unknown; to: unknown }[] = [];
  if (fullName && fullName !== user.fullName) {
    changes.push({ path: "fullName", from: user.fullName, to: fullName });
    user.fullName = fullName;
  }

  if (wantsPasscode) {
    const matches = await user.verifyPassword(currentPasscode!);
    if (!matches) {
      return NextResponse.json({ error: "The current passcode is incorrect." }, { status: 400 });
    }
    await user.setPassword(newPasscode!);
    user.failedLogins = 0;
    user.lockedUntil = undefined;
    changes.push({ path: "passcode", from: "(current)", to: "(changed)" });
  }

  if (changes.length === 0) return NextResponse.json({ ok: true, fullName: user.fullName });

  await user.save();
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "user_change",
    changes,
    ...requestMeta(request),
  });
  return NextResponse.json({ ok: true, fullName: user.fullName });
}
