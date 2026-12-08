import { describe, expect, it } from "vitest";
import {
  computeSectionStatus,
  computeSectionStatuses,
  isRecordComplete,
  countCompleteSections,
  missingSectionFields,
  dateIntegrityErrors,
} from "@/lib/sections";
import { SECTIONS, getSection } from "@/config/fields";
import type { FieldDef, SectionId } from "@/config/types";

function valueFor(field: FieldDef): any {
  switch (field.kind) {
    case "boolean":
      // false is a real answer ("No") and must count as filled.
      return false;
    case "number":
      return field.min ?? 1;
    case "date":
      return "2026-01-10";
    case "radio":
    case "select":
      return field.options?.[0]?.value ?? "option";
    case "checkbox":
      return [field.options?.[0]?.value ?? "option"];
    case "group": {
      const group: Record<string, any> = {};
      for (const sub of field.subFields ?? []) group[sub.key] = valueFor(sub);
      return group;
    }
    case "longtext":
      return "Long answer";
    case "text":
    default:
      if (field.key === "mrn") return "KF100001";
      if (field.key === "phone") return "0788123456";
      return "answer";
  }
}

function completeSection(sectionId: SectionId): Record<string, any> {
  const section = getSection(sectionId)!;
  const data: Record<string, any> = {};
  for (const field of section.fields) data[field.key] = valueFor(field);
  return data;
}

function record(overrides: Record<string, any> = {}): Record<string, any> {
  const data: Record<string, any> = {};
  for (const section of SECTIONS) {
    if (section.id === "custom") continue;
    data[section.dataKey] = completeSection(section.id);
  }
  return { ...data, ...overrides };
}

describe("section status", () => {
  it("marks a section with every field filled as complete", () => {
    expect(computeSectionStatus("identification", record())).toBe("complete");
    expect(computeSectionStatus("s1", record())).toBe("complete");
  });

  it("keeps a partially filled section in progress", () => {
    expect(
      computeSectionStatus("identification", { identification: { names: "UWISE Aline" } }),
    ).toBe("in_progress");
    expect(
      computeSectionStatus("s1", {
        s1_sociodemographic: { residence: "Kigali" },
      }),
    ).toBe("in_progress");
  });

  it("marks an untouched section as not started", () => {
    expect(computeSectionStatus("s1", record({ s1_sociodemographic: {} }))).toBe("not_started");
    expect(computeSectionStatus("s8", record({ s8_discharge: {} }))).toBe("not_started");
  });

  it("reports every unanswered field, not just the old required ones", () => {
    const section = getSection("s1")!;
    for (const field of section.fields) {
      const partial = completeSection("s1");
      delete partial[field.key];
      expect(
        missingSectionFields("s1", { s1_sociodemographic: partial }),
        `${field.key} should be reported missing`,
      ).toContain(field.label);
    }
  });

  it("accepts false as an answer for boolean fields", () => {
    const field = getSection("s7")!.fields.find((entry) => entry.kind === "boolean")!;
    const values = completeSection("s7");
    values[field.key] = null;
    expect(missingSectionFields("s7", { s7_postop: values })).toContain(field.label);
    values[field.key] = false;
    expect(missingSectionFields("s7", { s7_postop: values })).not.toContain(field.label);
  });

  it("requires every subfield of a group", () => {
    const partial = completeSection("s4");
    partial.hb = { value: 10.5 };
    expect(missingSectionFields("s4", { s4_preop: partial })).toContain("Hb");
    partial.hb = { value: 10.5, category: "mild" };
    expect(missingSectionFields("s4", { s4_preop: partial })).not.toContain("Hb");
  });

  it("s5 accepts PASP or TRV plus all other fields", () => {
    const withPasp = completeSection("s5");
    withPasp.trv = null;
    expect(missingSectionFields("s5", { s5_echo: withPasp })).toHaveLength(0);
    expect(computeSectionStatus("s5", { s5_echo: withPasp })).toBe("complete");

    const withTrv = completeSection("s5");
    withTrv.pasp = null;
    expect(missingSectionFields("s5", { s5_echo: withTrv })).toHaveLength(0);

    const neither = completeSection("s5");
    neither.pasp = null;
    neither.trv = null;
    expect(missingSectionFields("s5", { s5_echo: neither })).toContain("PASP or TRV");
    expect(computeSectionStatus("s5", { s5_echo: neither })).toBe("in_progress");
  });

  it("marks the whole record complete only when all 9 sections are complete", () => {
    expect(isRecordComplete(record())).toBe(true);
    expect(countCompleteSections(record())).toBe(9);

    const partial = record();
    delete partial.s8_discharge.dischargeStatus;
    expect(isRecordComplete(partial)).toBe(false);
    expect(countCompleteSections(partial)).toBe(8);
  });

  it("counts statuses across sections", () => {
    const statuses = computeSectionStatuses(
      record({ s1_sociodemographic: { residence: "Kigali" } }),
    );
    expect(statuses.identification).toBe("complete");
    expect(statuses.s1).toBe("in_progress");
    expect(statuses.s2).toBe("complete");
  });
});

describe("date integrity", () => {
  it("accepts a consistent timeline", () => {
    const data = {
      s6_intraop: { surgeryDate: "2026-01-10" },
      s7_postop: {
        icuAdmissionDate: "2026-01-10",
        icuDischargeDate: "2026-01-14",
      },
      s8_discharge: { hospitalDischargeDate: "2026-01-20" },
    };
    expect(dateIntegrityErrors(data)).toHaveLength(0);
  });

  it("rejects ICU admission before surgery", () => {
    const data = {
      s6_intraop: { surgeryDate: "2026-01-10" },
      s7_postop: { icuAdmissionDate: "2026-01-08" },
    };
    expect(dateIntegrityErrors(data)[0]).toMatch(/ICU admission date must be on or after/);
  });

  it("rejects ICU discharge before ICU admission", () => {
    const data = {
      s7_postop: { icuAdmissionDate: "2026-01-12", icuDischargeDate: "2026-01-11" },
    };
    expect(dateIntegrityErrors(data)[0]).toMatch(/ICU discharge date must be on or after/);
  });

  it("rejects hospital discharge before ICU discharge", () => {
    const data = {
      s7_postop: { icuDischargeDate: "2026-01-20" },
      s8_discharge: { hospitalDischargeDate: "2026-01-18" },
    };
    expect(dateIntegrityErrors(data)[0]).toMatch(/Hospital discharge date must be on or after/);
  });

  it("rejects a death date before surgery", () => {
    const data = {
      s6_intraop: { surgeryDate: "2026-01-10" },
      s8_discharge: { hospitalDeathDate: "2026-01-09" },
    };
    expect(dateIntegrityErrors(data)[0]).toMatch(/Date of hospital death must be on or after/);
  });
});
