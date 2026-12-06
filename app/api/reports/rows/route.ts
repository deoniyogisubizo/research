// Paginated, sorted rows for the reports table.

import { NextResponse } from "next/server";
import { getActor, hasRole } from "@/lib/server/session";
import { buildPatientQuery, type ReportFilters } from "@/lib/server/report-filter";
import Patient from "@/models/Patient";
import { connectDB, warmDB } from "@/lib/db";

warmDB();

export const dynamic = "force-dynamic";

const ALLOWED_SORT_KEYS = [
  "patientName",
  "surgeryDate",
  "urgency",
  "dischargeStatus",
  "phSeverity",
  "sex",
  "residence",
  "completion",
] as const;

function mapPatient(patient: any): any {
  const p = patient.data ?? {};
  const s6 = p.s6_intraop ?? {};
  const s8 = p.s8_discharge ?? {};
  const s5 = p.s5_echo ?? {};
  const s2 = p.s2_rhdHistory ?? {};
  const s7 = p.s7_postop ?? {};
  const s9 = p.s9_followup ?? {};
  const proc = s6.procedures ?? [];

  return {
    clientId: patient.clientId,
    patientName: patient.names ?? patient.studyId ?? "—",
    surgeryDate: s6.surgeryDate ? new Date(s6.surgeryDate).toISOString().slice(0, 10) : null,
    urgency: s6.urgency ?? "—",
    dischargeStatus: s8.dischargeStatus ?? "—",
    phSeverity: s5.phSeverity ?? "—",
    sex: p.identification?.sex ?? "—",
    residence: p.s1_sociodemographic?.residence ?? "—",
    completion: patient.status === "complete" ? "Complete" : "Incomplete",
    nyhaPreop: s2.nyhaPreop ?? "—",
    lvefPreop: s5.lvefSimpson ?? s5.lvefCategory ?? "—",
    paspPreop: s5.pasp ?? "—",
    tapsePreop: s5.tapse ?? "—",
    cpbTime: s6.cpbMinutes ?? "—",
    crossClampTime: s6.crossClampMinutes ?? "—",
    procedures: Array.isArray(proc) ? proc.join(", ") : (proc ?? "—"),
    icuLos: s7.icuLosDays ?? "—",
    hospitalLos: s8.hospitalLosDays ?? "—",
    nyhaDischarge: s8.dischargeNyha ?? "—",
    vitalStatus30d: s9.vitalStatus30d ?? "—",
    readmission30d: s9.readmission30d ? "Yes" : "No",
  };
}

export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  if (!hasRole(actor, ["admin", "viewer"])) {
    return NextResponse.json({ error: "Not authorised" }, { status: 403 });
  }

  const params = new URL(request.url).searchParams;
  const filters: ReportFilters = {
    period: (params.get("period") as ReportFilters["period"]) ?? undefined,
    ph: params.get("ph") ?? undefined,
    sex: params.get("sex") ?? undefined,
    dischargeStatus: params.get("dischargeStatus") ?? undefined,
    completion: (params.get("completion") as ReportFilters["completion"]) ?? undefined,
    residence: params.get("residence") ?? undefined,
  };

  const page = Math.max(1, parseInt(params.get("page") ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(params.get("limit") ?? "25", 10)));
  const sortKey = (params.get("sort") as typeof ALLOWED_SORT_KEYS[number]) ?? "surgeryDate";
  const order = params.get("order") === "asc" ? 1 : -1;

  if (!ALLOWED_SORT_KEYS.includes(sortKey)) {
    return NextResponse.json({ error: "Invalid sort key" }, { status: 400 });
  }

  await connectDB();
  const query = buildPatientQuery(filters);

  // Get total count for pagination
  const total = await Patient.countDocuments(query);

  // Build sort object
  const sort: Record<string, 1 | -1> = { [sortKey]: order };

  // Fetch page
  const docs = await Patient.find(query)
    .sort(sort)
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();

  const rows = docs.map(mapPatient);

  return NextResponse.json({ rows, total, page, limit });
}