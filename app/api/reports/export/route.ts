// Excel / CSV export. The workbook is generated server-side and streamed, so
// large exports do not time out. Every export is recorded in `exports` and
// `auditlogs`.

import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { getActor, hasRole, requestMeta } from "@/lib/server/session";
import { findForReport, describeFilters, type ReportFilters } from "@/lib/server/report-filter";
import { toPatientView } from "@/lib/server/patients";
import { workbookToStream, toCsv, type ExportMeta } from "@/lib/export";
import Export from "@/models/Export";
import { writeAudit } from "@/lib/audit";
import { countCompleteSections } from "@/lib/sections";
import { totalQuestions } from "@/config/fields";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin", "viewer"])) {
    return NextResponse.json({ error: "Not authorised" }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const deidentified = params.get("deidentified") === "1";
  if (actor.role === "viewer" && !deidentified) {
    return NextResponse.json({ error: "Viewers may only export the de-identified workbook" }, { status: 403 });
  }
  const format = params.get("format") === "csv" ? "csv" : "xlsx";
  const filters: ReportFilters = {
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    ph: params.get("ph") ?? undefined,
    sex: params.get("sex") ?? undefined,
    dischargeStatus: params.get("dischargeStatus") ?? undefined,
    completion: (params.get("completion") as ReportFilters["completion"]) ?? undefined,
    residence: params.get("residence") ?? undefined,
  };

  const docs = await findForReport(filters);
  const patients = docs.map(toPatientView);
  const views = deidentified
    ? patients.map((patient) => ({ ...patient, names: null, phone: null, mrn: null }))
    : patients;
  const meta: ExportMeta = {
    title: "Preoperative Pulmonary Hypertension and Early Outcomes After RHD Surgery in Rwanda",
    exportedBy: actor.username,
    exportedAt: new Date(),
    filters: describeFilters(filters),
    deidentified,
    recordCount: patients.length,
    completeCount: patients.filter((patient) => countCompleteSections(patient.data) === 9).length,
    incompleteCount: patients.filter((patient) => countCompleteSections(patient.data) < 9).length,
  };

  await Export.create({
    userId: actor.userId,
    username: actor.username,
    filters: describeFilters(filters),
    deidentified,
    recordCount: patients.length,
    format,
  });
  await writeAudit({
    userId: actor.userId,
    username: actor.username,
    action: "export",
    mrn: undefined,
    changes: [
      { path: "export", from: null, to: `${format}${deidentified ? " (de-identified)" : ""}, ${patients.length} records, ${totalQuestions()} questions` },
    ],
    ...requestMeta(request),
  });

  const stamp = meta.exportedAt.toISOString().slice(0, 10);
  if (format === "csv") {
    const csv = toCsv(views, meta);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="rhd-data-${stamp}.csv"`,
      },
    });
  }

  const stream = await workbookToStream(views, meta);
  const webStream = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="rhd-data-${stamp}.xlsx"`,
    },
  });
}