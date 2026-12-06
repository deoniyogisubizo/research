// Shared filter builder for the reports page and the export route.
// The date filter operates on the "research done" date (record createdAt),
// not the surgery date, per requirements.

import Patient from "@/models/Patient";

export type ReportPeriod = "7d" | "15d" | "30d" | "all";

export interface ReportFilters {
  period?: ReportPeriod;
  from?: string;
  to?: string;
  ph?: string;
  sex?: string;
  dischargeStatus?: string;
  completion?: "complete" | "all";
  residence?: string;
}

function periodToDateRange(period: ReportPeriod): { from: Date; to: Date } | null {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  let start: Date;
  switch (period) {
    case "7d":
      start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: end };
    case "15d":
      start = new Date(end.getTime() - 15 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: end };
    case "30d":
      start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: end };
    case "all":
      return null;
    default:
      return null;
  }
}

function parseDateOrNull(dateStr: string | undefined): Date | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

export function buildPatientQuery(filters: ReportFilters): Record<string, any> {
  const query: Record<string, any> = { deletedAt: null };
  const range = filters.period ? periodToDateRange(filters.period) : null;
  if (range) {
    query.createdAt = { $gte: range.from, $lte: range.to };
  } else if (filters.from || filters.to) {
    const from = parseDateOrNull(filters.from);
    const to = parseDateOrNull(filters.to);
    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = from;
      if (to) {
        const endOfDay = new Date(to);
        endOfDay.setHours(23, 59, 59, 999);
        query.createdAt.$lte = endOfDay;
      }
    }
  }
  if (filters.ph && filters.ph !== "all") query["data.s5_echo.phSeverity"] = filters.ph;
  if (filters.sex && filters.sex !== "all") query["data.identification.sex"] = filters.sex;
  if (filters.dischargeStatus && filters.dischargeStatus !== "all") {
    query["data.s8_discharge.dischargeStatus"] = filters.dischargeStatus;
  }
  if (filters.residence && filters.residence !== "all") {
    query["data.s1_sociodemographic.residence"] = filters.residence;
  }
  if (filters.completion === "complete") query.status = "complete";
  return query;
}

export function describeFilters(filters: ReportFilters): Record<string, string> {
  const periodLabels: Record<ReportPeriod, string> = {
    "7d": "Last 7 days",
    "15d": "Last 15 days",
    "30d": "Last 30 days",
    all: "All time",
  };
  const result: Record<string, string> = {
    period: filters.period ? periodLabels[filters.period] : "All time",
    "PH severity": filters.ph && filters.ph !== "all" ? filters.ph : "all",
    sex: filters.sex && filters.sex !== "all" ? filters.sex : "all",
    "discharge status":
      filters.dischargeStatus && filters.dischargeStatus !== "all" ? filters.dischargeStatus : "all",
    residence: filters.residence && filters.residence !== "all" ? filters.residence : "all",
    completion: filters.completion === "complete" ? "complete only" : "all",
  };
  if (filters.from && filters.to) {
    result["custom from"] = filters.from;
    result["custom to"] = filters.to;
  }
  return result;
}

export async function countByFilters(filters: ReportFilters) {
  const query = buildPatientQuery(filters);
  const [total, complete] = await Promise.all([
    Patient.countDocuments(query),
    Patient.countDocuments({ ...query, status: "complete" }),
  ]);
  return { total, complete, incomplete: total - complete };
}

export async function findForReport(filters: ReportFilters) {
  const query = buildPatientQuery(filters);
  return Patient.find(query).sort({ createdAt: -1, updatedAt: -1 });
}