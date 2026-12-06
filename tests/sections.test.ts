import { describe, expect, it } from "vitest";
import {
  computeSectionStatus,
  computeSectionStatuses,
  isRecordComplete,
  countCompleteSections,
  missingRequiredFields,
  dateIntegrityErrors,
} from "@/lib/sections";

const IDENT = {
  names: "UWISE Aline",
  mrn: "KF100001",
  age: 34,
  sex: "Female",
};

function record(data: Record<string, any>): Record<string, any> {
  return { identification: IDENT, ...data };
}

describe("section status", () => {
  it("identification with all required fields is complete", () => {
    expect(computeSectionStatus("identification", record({}))).toBe("complete");
  });

  it("identification with only the name is in progress", () => {
    expect(computeSectionStatus("identification", { identification: { names: "UWISE Aline" } })).toBe(
      "in_progress",
    );
  });

  it("an untouched optional section is not started", () => {
    expect(computeSectionStatus("s1", record({}))).toBe("not_started");
  });

  it("an optional section becomes complete as soon as anything is entered", () => {
    const data = record({ s1_sociodemographic: { residence: "Kigali" } });
    expect(computeSectionStatus("s1", data)).toBe("complete");
  });

  it("s5 needs PASP or TRV plus the severity class", () => {
    const missing = missingRequiredFields("s5", record({ s5_echo: { lvefSimpson: 55 } }));
    expect(missing).toContain("PASP or TRV");
    expect(missing).toContain("Pulmonary Hypertension Severity Classification");
    const withPasp = record({ s5_echo: { pasp: 60, phSeverity: "Severe" } });
    expect(missingRequiredFields("s5", withPasp)).toHaveLength(0);
    expect(computeSectionStatus("s5", withPasp)).toBe("complete");
    const withTrv = record({ s5_echo: { trv: 3.2, phSeverity: "Moderate" } });
    expect(missingRequiredFields("s5", withTrv)).toHaveLength(0);
  });

  it("s6 needs the surgery date and procedures", () => {
    const data = record({ s6_intraop: { surgeryDate: "2026-01-10" } });
    expect(missingRequiredFields("s6", data)).toContain("Procedure(s)");
    const complete = record({
      s6_intraop: { surgeryDate: "2026-01-10", procedures: ["MV replacement"] },
    });
    expect(missingRequiredFields("s6", complete)).toHaveLength(0);
  });

  it("s8 needs the discharge status", () => {
    expect(missingRequiredFields("s8", record({}))).toContain("Status at the time of discharge");
    expect(
      missingRequiredFields("s8", record({ s8_discharge: { dischargeStatus: "Alive" } })),
    ).toHaveLength(0);
  });

  it("a record is complete only when all 9 sections are complete", () => {
    const partial = record({ s1_sociodemographic: { residence: "Kigali" } });
    expect(isRecordComplete(partial)).toBe(false);
    expect(countCompleteSections(partial)).toBe(1);

    const full = record({
      s1_sociodemographic: { residence: "Kigali" },
      s2_rhdHistory: { nyhaPreop: "II" },
      s3_comorbidities: { smoking: "Never" },
      s4_preop: { weightKg: 60 },
      s5_echo: { pasp: 45, phSeverity: "Mild" },
      s6_intraop: { surgeryDate: "2026-02-01", procedures: ["MV replacement"] },
      s7_postop: { ventilationHours: 12 },
      s8_discharge: { dischargeStatus: "Alive" },
      s9_followup: { vitalStatus30d: "Alive" },
    });
    expect(isRecordComplete(full)).toBe(true);
    expect(countCompleteSections(full)).toBe(9);
  });

  it("counts statuses across sections", () => {
    const statuses = computeSectionStatuses(record({ s1_sociodemographic: { residence: "Kigali" } }));
    expect(statuses.identification).toBe("complete");
    expect(statuses.s1).toBe("complete");
    expect(statuses.s2).toBe("not_started");
  });
});

describe("date integrity", () => {
  it("accepts a consistent timeline", () => {
    const data = record({
      s6_intraop: { surgeryDate: "2026-01-10" },
      s7_postop: {
        icuAdmissionDate: "2026-01-10",
        icuDischargeDate: "2026-01-14",
      },
      s8_discharge: { hospitalDischargeDate: "2026-01-20" },
    });
    expect(dateIntegrityErrors(data)).toHaveLength(0);
  });

  it("rejects ICU admission before surgery", () => {
    const data = record({
      s6_intraop: { surgeryDate: "2026-01-10" },
      s7_postop: { icuAdmissionDate: "2026-01-08" },
    });
    expect(dateIntegrityErrors(data)[0]).toMatch(/ICU admission date must be on or after/);
  });

  it("rejects ICU discharge before ICU admission", () => {
    const data = record({
      s7_postop: { icuAdmissionDate: "2026-01-12", icuDischargeDate: "2026-01-11" },
    });
    expect(dateIntegrityErrors(data)[0]).toMatch(/ICU discharge date must be on or after/);
  });

  it("rejects hospital discharge before ICU discharge", () => {
    const data = record({
      s7_postop: { icuDischargeDate: "2026-01-20" },
      s8_discharge: { hospitalDischargeDate: "2026-01-18" },
    });
    expect(dateIntegrityErrors(data)[0]).toMatch(/Hospital discharge date must be on or after/);
  });

  it("rejects a death date before surgery", () => {
    const data = record({
      s6_intraop: { surgeryDate: "2026-01-10" },
      s8_discharge: { hospitalDeathDate: "2026-01-09" },
    });
    expect(dateIntegrityErrors(data)[0]).toMatch(/Date of hospital death must be on or after/);
  });
});