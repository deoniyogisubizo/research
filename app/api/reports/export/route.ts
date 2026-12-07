// Excel / CSV export. Two modes:
// - "full": the complete 156-question workbook (legacy default)
// - "report": the filtered table view with key columns for the reports page

import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { connectDB, warmDB } from "@/lib/db";
import { getActor, hasRole, requestMeta } from "@/lib/server/session";
import { findForReport, describeFilters, type ReportFilters } from "@/lib/server/report-filter";
import { toPatientView } from "@/lib/server/patients";
import { workbookToStream, toCsv, type ExportMeta, workbookToStreamReport, toCsvReport } from "@/lib/export";
import Export from "@/models/Export";
import { writeAudit } from "@/lib/audit";
import { countCompleteSections } from "@/lib/sections";
import { totalQuestions } from "@/config/fields";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Pull a finished Node stream into a Buffer so the response is a plain,
 *  well-formed body. Buffering (instead of streaming through a web Readable)
 *  is the reliable way to return binary files from serverless functions. */
async function streamToBuffer(stream: Readable): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const s = stream as Readable;
    s.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    s.on("end", () => resolve(Buffer.concat(chunks)));
    s.on("error", (err) => reject(err));
  });
}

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
  const mode = params.get("mode") === "report" ? "report" : "full";

  const filters: ReportFilters = {
    period: (params.get("period") as ReportFilters["period"]) ?? undefined,
    ph: params.get("ph") ?? undefined,
    sex: params.get("sex") ?? undefined,
    dischargeStatus: params.get("dischargeStatus") ?? undefined,
    completion: (params.get("completion") as ReportFilters["completion"]) ?? undefined,
    residence: params.get("residence") ?? undefined,
  };

  await connectDB();
  const docs = await findForReport(filters);
  const patients = docs.map(toPatientView);  const views = deidentified
    ? patients.map((patient) => ({ ...patient, names: null, phone: null, mrn: null }))
    : patients;

  const periodLabels: Record<Exclude<ReportFilters["period"], undefined>, string> = {
    "7d": "Last 7 days",
    "15d": "Last 15 days",
    "30d": "Last 30 days",
    all: "All time",
  };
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
    filters: { ...describeFilters(filters), mode },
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
      { path: "export", from: null, to: `${format}${deidentified ? " (de-identified)" : ""}, ${mode}, ${patients.length} records` },
    ],
    ...requestMeta(request),
  });

  const stamp = meta.exportedAt.toISOString().slice(0, 10);
  const filenameBase = mode === "report" ? `rhd-report-${stamp}` : `rhd-data-${stamp}`;

  if (format === "csv") {
    const csv = mode === "report" ? toCsvReport(views, meta, filters) : toCsv(views, meta);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filenameBase}.csv"`,
      },
    });
  }

  const stream = mode === "report"
    ? await workbookToStreamReport(views, meta, filters)
    : await workbookToStream(views, meta);
  const buffer = await streamToBuffer(stream);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filenameBase}.xlsx"`,
    },
  });
}