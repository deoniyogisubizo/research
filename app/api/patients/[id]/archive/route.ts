// Archive / unarchive a record.
//
// Archive is deliberately weaker than delete: it removes the record from the
// working queue but keeps it in the study dataset, so clerks and admins may do
// it and the record stays fully editable. Exports and reports are unaffected.

import { NextResponse } from "next/server";
import { getActor, requestMeta } from "@/lib/server/session";
import { archivePatient, unarchivePatient } from "@/lib/server/patients";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role === "viewer") {
    return NextResponse.json({ error: "Viewers cannot archive records" }, { status: 403 });
  }
  const result = await archivePatient({ patientId: params.id }, actor, requestMeta(request));
  if (!result.ok) {
    const status = result.code === "not_found" ? 404 : result.code === "deleted" ? 409 : 400;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role === "viewer") {
    return NextResponse.json({ error: "Viewers cannot unarchive records" }, { status: 403 });
  }
  const result = await unarchivePatient({ patientId: params.id }, actor, requestMeta(request));
  if (!result.ok) {
    const status = result.code === "not_found" ? 404 : 400;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }
  return NextResponse.json({ ok: true });
}