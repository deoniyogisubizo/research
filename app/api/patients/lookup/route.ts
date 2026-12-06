// Live MRN duplicate check while a clerk types.

import { NextResponse } from "next/server";
import { findDuplicateMrn } from "@/lib/server/patients";
import { getActor } from "@/lib/server/session";
import { isValidMrn } from "@/lib/mrn";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const mrn = new URL(request.url).searchParams.get("mrn")?.trim().toUpperCase() ?? "";
  if (!mrn) return NextResponse.json({ found: false, formatOk: false });
  const formatOk = isValidMrn(mrn);
  if (!formatOk) return NextResponse.json({ found: false, formatOk });
  const existing = await findDuplicateMrn(mrn);
  return NextResponse.json({
    found: Boolean(existing),
    formatOk,
    patientId: existing?._id ?? null,
    studyId: existing?.studyId ?? null,
  });
}