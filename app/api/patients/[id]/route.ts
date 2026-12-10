// Single record: read, section update (optimistic concurrency), soft delete.

import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { connectDB, warmDB } from "@/lib/db";
import Patient from "@/models/Patient";
import { getActor, hasRole, requestMeta } from "@/lib/server/session";
import { softDeletePatient, toPatientView, updateSection } from "@/lib/server/patients";
import { SECTIONS } from "@/config/fields";
import type { SectionId } from "@/config/types";

warmDB();

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  sectionId: z.string(),
  fields: z.record(z.any()),
  version: z.number().int().optional(),
  sectionUpdatedAt: z.string().optional(),
  markComplete: z.boolean().optional(),
});

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  await connectDB();
  const doc = await Patient.findOne({
    $or: [{ _id: validObjectId(params.id) ?? undefined }, { clientId: params.id }],
    deletedAt: null,
  });
  if (!doc) return NextResponse.json({ error: "Record not found" }, { status: 404 });
  const view = toPatientView(doc);
  if (actor.role === "viewer") {
    return NextResponse.json({ patient: { ...view, names: null, phone: null } });
  }
  return NextResponse.json({ patient: view });
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (actor.role === "viewer") {
    return NextResponse.json({ error: "Viewers cannot edit records" }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  }
  if (!SECTIONS.some((s) => s.id === parsed.data.sectionId)) {
    return NextResponse.json({ error: "Unknown section" }, { status: 400 });
  }
  const result = await updateSection(
    {
      patientId: validObjectId(params.id)?.toString(),
      clientId: validObjectId(params.id) ? undefined : params.id,
      sectionId: parsed.data.sectionId as SectionId,
      fields: parsed.data.fields,
      version: parsed.data.version,
      sectionUpdatedAt: parsed.data.sectionUpdatedAt ?? null,
      markComplete: parsed.data.markComplete,
    },
    actor,
    requestMeta(request),
  );
  if (!result.ok) {
    const status = result.code === "version_conflict" ? 409 : result.code === "not_found" ? 404 : 400;
    return NextResponse.json(
      { error: result.error, code: result.code, serverVersion: result.serverVersion, serverSection: result.serverSection, serverUpdatedAt: result.serverUpdatedAt },
      { status },
    );
  }
  return NextResponse.json({ patient: result.patient, changes: result.changes });
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin"])) {
    return NextResponse.json({ error: "Only admins can delete records" }, { status: 403 });
  }
  // Accept both MongoDB _id and clientId (like GET endpoint)
  const isObjectId = /^[a-f\d]{24}$/i.test(params.id);
  let patientId = isObjectId ? params.id : "";
  if (!isObjectId) {
    const doc = await Patient.findOne({ clientId: params.id, deletedAt: null }).select("_id").lean<{ _id: Types.ObjectId }>();
    patientId = doc?._id?.toString() ?? "";
  }
  if (!patientId) {
    return NextResponse.json({ error: "Record not found", code: "not_found" }, { status: 404 });
  }
  const result = await softDeletePatient({ patientId }, actor, requestMeta(_request));
  if (!result.ok) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: result.code === "not_found" ? 404 : 400 });
  }
  return NextResponse.json({ ok: true });
}

function validObjectId(value: string) {
  return /^[a-f\d]{24}$/i.test(value) ? new Types.ObjectId(value) : null;
}