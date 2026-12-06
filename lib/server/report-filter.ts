// Shared filter builder for the reports page and the export route.

import Patient from "@/models/Patient";

export interface ReportFilters {
  from?: string;
  to?: string;
  ph?: string;
  sex?: string;
  dischargeStatus?: string;
  completion?: "complete" | "all";
  residence?: string;
}

export function buildPatientQuery(filters: ReportFilters): Record<string, any> {
  const query: Record<string, any> = { deletedAt: null };
  if (filters.from || filters.to) {
    query["data.s6_intraop.surgeryDate"] = {};
    if (filters.from) query["data.s6_intraop.surgeryDate"].$gte = new Date(filters.from);
    if (filters.to) query["data.s6_intraop.surgeryDate"].$lte = new Date(`${filters.to}T23:59:59`);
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
  return {
    "surgery from": filters.from || "any",
    "surgery to": filters.to || "any",
    "PH severity": filters.ph && filters.ph !== "all" ? filters.ph : "all",
    sex: filters.sex && filters.sex !== "all" ? filters.sex : "all",
    "discharge status":
      filters.dischargeStatus && filters.dischargeStatus !== "all" ? filters.dischargeStatus : "all",
    residence: filters.residence && filters.residence !== "all" ? filters.residence : "all",
    completion: filters.completion === "complete" ? "complete only" : "all",
  };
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
  return Patient.find(query).sort({ "data.s6_intraop.surgeryDate": -1, updatedAt: -1 });
}