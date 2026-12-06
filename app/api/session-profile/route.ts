// Current session profile, cached in Dexie after login so a clerk can keep
// working offline for up to 72 h.

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  return NextResponse.json({
    id: session.user.id,
    username: session.user.username,
    role: session.user.role,
    fullName: session.user.name ?? session.user.username,
  });
}