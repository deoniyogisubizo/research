// Auto-create a new patient with the next sequential MRN (RHD001, RHD002, ...).

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { getActor, requestMeta } from "@/lib/server/session";
import { createPatient, getNextMrn } from "@/lib/server/patients";
import { nextClientId } from "@/lib/offline/counter";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role === "viewer") {
    return NextResponse.json({ error: "Viewers cannot create records" }, { status: 403 });
  }
  await connectDB();

  const mrn = await getNextMrn();
  const clientId = await nextClientId();

  const result = await createPatient(
    { clientId, mrn, data: { identification: { mrn } } },
    actor,
    requestMeta(request),
  );

  if (!result.ok) {
    // Race condition: another request may have taken this MRN.
    // Retry once with a fresh MRN.
    if (result.code === "duplicate_mrn") {
      const retryMrn = await getNextMrn();
      const retryClientId = await nextClientId();
      const retry = await createPatient(
        { clientId: retryClientId, mrn: retryMrn, data: { identification: { mrn: retryMrn } } },
        actor,
        requestMeta(request),
      );
      if (retry.ok) {
        return NextResponse.json({ patient: retry.patient }, { status: 201 });
      }
    }
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.code === "duplicate_mrn" ? 409 : 400 });
  }

  return NextResponse.json({ patient: result.patient }, { status: 201 });
}