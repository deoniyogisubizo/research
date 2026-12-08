import { describe, expect, it } from "vitest";
import {
  ALL_FIELDS,
  SECTIONS,
  sectionDataKeys,
  allQuestionNumbers,
  totalQuestions,
  sectionDataKey,
  getSection,
} from "@/config/fields";
import { isFieldVisible, hiddenFieldValues } from "@/lib/rules";
import { deriveSection, DERIVED_HANDLERS } from "@/lib/derived";
import { EXPORT_COLUMNS } from "@/lib/export";
import { buildFieldEntry } from "@/schemas/fields";
import { validateSectionData } from "@/schemas";
import { z } from "zod";

describe("field registry", () => {
  it("covers all 156 questions exactly once each", () => {
    const numbers = allQuestionNumbers();
    expect(numbers).toHaveLength(156);
    expect(numbers[0]).toBe(1);
    expect(numbers[155]).toBe(156);
    expect(totalQuestions()).toBe(156);
  });

  it("has unique field keys inside every section", () => {
    for (const section of SECTIONS) {
      const keys = section.fields.map((field) => field.key);
      expect(new Set(keys).size, `duplicate keys in ${section.id}`).toBe(keys.length);
    }
  });

  it("maps every section to its data key", () => {
    expect(sectionDataKey("identification")).toBe("identification");
    expect(sectionDataKey("s1")).toBe("s1_sociodemographic");
    expect(sectionDataKey("s2")).toBe("s2_rhdHistory");
    expect(sectionDataKey("s3")).toBe("s3_comorbidities");
    expect(sectionDataKey("s4")).toBe("s4_preop");
    expect(sectionDataKey("s5")).toBe("s5_echo");
    expect(sectionDataKey("s6")).toBe("s6_intraop");
    expect(sectionDataKey("s7")).toBe("s7_postop");
    expect(sectionDataKey("s8")).toBe("s8_discharge");
    expect(sectionDataKey("s9")).toBe("s9_followup");
  });

  it("includes the Other sibling keys for multi-select fields", () => {
    const keys = sectionDataKeys("s3");
    expect(keys).toContain("comorbidities");
    expect(keys).toContain("comorbiditiesOther");
  });

  it("marks identification, s5, s6 and s8 required fields", () => {
    const identification = getSection("identification")!;
    expect(identification.fields.filter((f) => f.required).map((f) => f.key).sort()).toEqual(
      ["age", "mrn", "names", "sex"].sort(),
    );
    expect(getSection("s8")!.fields.find((f) => f.key === "dischargeStatus")?.required).toBe(true);
    expect(getSection("s5")!.fields.find((f) => f.key === "phSeverity")?.required).toBe(true);
    expect(getSection("s6")!.fields.filter((f) => f.required).map((f) => f.key).sort()).toEqual(
      ["procedures", "surgeryDate"].sort(),
    );
  });

  it("builds one Excel column per variable, expanding multi-selects", () => {
    // 156 questions, more columns because multi-selects become 0/1 columns.
    expect(EXPORT_COLUMNS.length).toBeGreaterThan(156);
    expect(EXPORT_COLUMNS.some((column) => column.key === "currentSymptoms__Syncope")).toBe(true);
    expect(EXPORT_COLUMNS.some((column) => column.key === "pasp")).toBe(true);
    expect(EXPORT_COLUMNS.some((column) => column.key === "phSeverity")).toBe(true);
  });

  it("every export column has a unique key", () => {
    const keys = EXPORT_COLUMNS.map((column) => column.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("conditional visibility", () => {
  it("shows every question exactly as the PDF prints it (no hidden fields)", () => {
    // The registry mirrors the printed questionnaire one-to-one: no field is
    // hidden behind a conditional, and the "(if ...)" hints stay in the labels.
    for (const field of ALL_FIELDS) {
      expect(isFieldVisible(field, {}), `${field.label} should always be visible`).toBe(true);
    }
    expect(getSection("s2")!.fields.find((f) => f.key === "delayReasonsVisit")?.label).toBe(
      "Reason for delay to visit healthcare facility (if >1 month)",
    );
    expect(Object.keys(hiddenFieldValues("s6", { s6_intraop: { procedures: ["CABG"] } }))).toHaveLength(0);
  });
});

describe("derived values", () => {
  it("keeps every question manual, exactly as printed in the PDF", () => {
    // No auto-calculated fields: the registry has no `derived` entries, so every
    // question is answered by the clerk.
    for (const field of ALL_FIELDS) {
      expect(field.derived, `${field.label} is derived`).toBeUndefined();
    }
    expect(Object.keys(deriveSection("s5", { pasp: 62 }, {})).length).toBe(0);
  });

  it("every derived name in the registry has a handler", () => {
    for (const field of ALL_FIELDS) {
      if (field.derived) {
        expect(DERIVED_HANDLERS[field.derived], `${field.key} -> ${field.derived}`).toBeTypeOf(
          "function",
        );
      }
    }
  });
});

describe("zod builders", () => {
  it("rejects an out-of-range Hb with a human message", () => {
    const group = getSection("s4")!.fields.find((f) => f.key === "hb")!;
    const value = group.subFields!.find((sub) => sub.key === "value")!;
    const schema = z.object(buildFieldEntry(group));
    const parsed = schema.safeParse({ hb: { value: 25 } });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toBe("Hb must be between 3 and 20 g/dL");
    }
  });

  it("rejects an invalid Rwandan phone number", () => {
    const field = getSection("identification")!.fields.find((f) => f.key === "phone")!;
    const schema = z.object(buildFieldEntry(field));
    expect(schema.safeParse({ phone: "0788123456" }).success).toBe(true);
    expect(schema.safeParse({ phone: "1234" }).success).toBe(false);
  });

  it("accepts empty answers even in sections whose fields are marked required", () => {
    // Completion is an indicator, not a save gate. These sections used to
    // reject empty data; blank answers must now save and be filled later.
    for (const id of ["identification", "s5", "s6", "s8"] as const) {
      expect(validateSectionData(id, {}).success, `${id} should accept empty data`).toBe(true);
    }
  });
});