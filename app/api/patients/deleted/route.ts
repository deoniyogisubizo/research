// "Empty deleted" - permanently removes every soft-deleted record at once.
// Irreversible; the audit log keeps one purge entry per record.

import { NextResponse } from "next/server";
import { getActor, requestMeta } from "@/lib/server/session";
import { purgeDeletedPatients } from "@/lib/server/patients";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only admins can permanently delete records" }, { status: 403 });
  }
  const result = await purgeDeletedPatients(actor, requestMeta(request));
  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: 400 });
  }
  return NextResponse.json({ ok: true, purged: (result as { purged: number }).purged });
}