// Permanently remove one already-soft-deleted record. Irreversible.

import { NextResponse } from "next/server";
import { getActor, requestMeta } from "@/lib/server/session";
import { purgePatient } from "@/lib/server/patients";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only admins can permanently delete records" }, { status: 403 });
  }
  const result = await purgePatient({ patientId: params.id }, actor, requestMeta(request));
  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.code === "not_found" ? 404 : 400 });
  }
  return NextResponse.json({ ok: true });
}