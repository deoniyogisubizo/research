// Patient list (recent + MRN search) and record creation.

import { NextResponse } from "next/server";
import { z } from "zod";
import { connectDB, warmDB } from "@/lib/db";
import Patient from "@/models/Patient";
import { getActor, requestMeta } from "@/lib/server/session";
import { createPatient, listRecentPatients, toPatientView } from "@/lib/server/patients";

// Pre-warm the DB connection pool on module load so the first request is fast.
warmDB();

export const dynamic = "force-dynamic";

const createSchema = z.object({
  clientId: z.string().min(4).max(64),
  mrn: z.string().min(4).max(12),
  data: z.record(z.any()).optional(),
});

export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  await connectDB();
  const url = new URL(request.url);
  const mrn = url.searchParams.get("mrn")?.trim().toUpperCase();
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 20), 1000);

  if (mrn) {
    const doc = await Patient.findOne({
      mrn: { $regex: `^${escapeRegex(mrn)}` },
      deletedAt: null,
    }).collation({ locale: "en", strength: 2 });
    return NextResponse.json({ patients: doc ? [toPatientView(doc)] : [] });
  }

  const patients = await listRecentPatients(limit);
  return NextResponse.json({
    patients: patients.map((p) =>
      actor.role === "viewer"
        ? { ...p, names: null, phone: null }
        : p,
    ),
  });
}

export async function POST(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role === "viewer") {
    return NextResponse.json({ error: "Viewers cannot create records" }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  const result = await createPatient(parsed.data, actor, requestMeta(request));
  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.code === "duplicate_mrn" ? 409 : 400 });
  }
  return NextResponse.json({ patient: result.patient }, { status: 201 });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}