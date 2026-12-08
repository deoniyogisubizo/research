// Marks a record finished. Unanswered fields no longer block finishing: the
// summary lists the empty fields as a reminder, and the record can be finished
// now and completed later.

import { NextResponse } from "next/server";
import { getActor, requestMeta } from "@/lib/server/session";
import { connectDB, warmDB } from "@/lib/db";
import Patient from "@/models/Patient";
import { computeSectionStatuses } from "@/lib/sections";
import { writeAudit } from "@/lib/audit";
import { loadFormQuestions } from "@/lib/server/form-settings";

warmDB();

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  await connectDB();
  const doc = await Patient.findOne({ clientId: params.id, deletedAt: null });
  if (!doc) return NextResponse.json({ error: "Record not found" }, { status: 404 });

  const customQuestions = await loadFormQuestions();
  const statuses = computeSectionStatuses(doc.data, customQuestions);
  await Patient.updateOne(
    { _id: doc._id },
    { $set: { status: "complete", sectionStatus: statuses }, $inc: { version: 1 } },
  );
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "update",
    patientId: String(doc._id),
    mrn: doc.mrn,
    changes: [{ path: "status", from: doc.status, to: "complete" }],
    ...requestMeta(request),
  });
  return NextResponse.json({ ok: true });
}
