// Marks a record complete once every section passes its required-field rules.

import { NextResponse } from "next/server";
import { getActor, requestMeta } from "@/lib/server/session";
import { connectDB, warmDB } from "@/lib/db";
import Patient from "@/models/Patient";
import { computeSectionStatuses, missingRequiredFields } from "@/lib/sections";
import { writeAudit } from "@/lib/audit";
import { getSection } from "@/config/fields";
import type { SectionId } from "@/config/types";
import { loadFormQuestions } from "@/lib/server/form-settings";
import {
  customQuestionStatus,
  questionsForSection,
  validateCustomAnswers,
} from "@/lib/custom-questions";

warmDB();

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  await connectDB();
  const doc = await Patient.findOne({ clientId: params.id, deletedAt: null });
  if (!doc) return NextResponse.json({ error: "Record not found" }, { status: 404 });

  const missing: Record<string, string[]> = {};
  for (const sectionId of ["identification", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"] as SectionId[]) {
    const fields = missingRequiredFields(sectionId, doc.data);
    if (fields.length > 0) {
      const section = getSection(sectionId)!;
      missing[section.num ? `S${section.num}. ${section.title}` : section.title] = fields;
    }
  }
  // Only the questions targeted at the "Additional questions" section gate the
  // finish here; questions added to numbered sections are enforced when that
  // section is saved (see lib/server/patients.ts).
  const customQuestions = questionsForSection(await loadFormQuestions(), "custom");
  const customValidation = validateCustomAnswers(customQuestions, doc.data?.custom ?? {});
  if (!customValidation.success) {
    missing["Additional questions"] = Object.values(customValidation.issues);
  }

  if (Object.keys(missing).length > 0) {
    return NextResponse.json({ error: "Required fields are still missing", missing }, { status: 400 });
  }

  const statuses = computeSectionStatuses(doc.data);
  statuses.custom = customQuestionStatus(customQuestions, doc.data?.custom);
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