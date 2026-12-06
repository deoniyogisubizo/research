// Maps the `derived` name on each registry field to a calculation in lib/calc.ts.
// Used for live suggestions in the UI and for server-side recomputation before
// every write (lib/server/derive.ts) so stale clients cannot corrupt data.

import * as calc from "./calc";
import type { SectionId } from "@/config/types";
import { fieldsOf } from "@/config/fields";

type Handler = (section: Record<string, any>, root: Record<string, any>) => unknown;

export const DERIVED_HANDLERS: Record<string, Handler> = {
  bmi: (s) => calc.computeBmi(s.weightKg, s.heightCm),
  hbCategory: (s, r) => calc.classifyHb(s.hbValue, r?.identification?.sex),
  hctCategory: (s, r) => calc.classifyHct(s.hctValue, r?.identification?.sex),
  plateletsCategory: (s) => calc.classifyPlatelets(s.plateletsValue),
  creatinineCategory: (s) => calc.classifyCreatinine(s.creatinineValue),
  ureaCategory: (s) => calc.classifyUrea(s.ureaValue),
  egfrCategory: (s) => calc.classifyEgfr(s.egfrValue),
  albuminCategory: (s) => calc.classifyAlbumin(s.albuminValue),
  lveddCategory: (s, r) => calc.classifyLvedd(s.lvedd, r?.identification?.sex),
  lvesdCategory: (s) => calc.classifyLvesd(s.lvesd),
  lvefCategory: (s) => calc.classifyLvef(s.lvefSimpson),
  laSizeCategory: (s, r) => calc.classifyLaSize(s.laDiameter, r?.identification?.sex),
  trvCategory: (s) => calc.classifyTrv(s.trv),
  trGradient: (s) => calc.computeTrGradient(s.trv),
  rap: (s) => calc.autoRap(s.ivcDiameter, s.rapCollapsePercent),
  pasp: (s) => {
    const gradient = s.trGradient ?? calc.computeTrGradient(s.trv);
    return calc.computePasp(gradient, s.rap);
  },
  phSeverity: (s) => calc.classifyPhSeverity(s.pasp),
  cpbCategory: (s) => calc.classifyCpbMinutes(s.cpbMinutes),
  crossClampCategory: (s) => calc.classifyCrossClampMinutes(s.crossClampMinutes),
  valvesOperated: (s) => calc.suggestValvesOperated(s.procedures),
  visAdmissionCategory: (s) => calc.classifyVis(calc.computeVis(s.visAdmissionInputs ?? {})),
  icuLosDays: (s) => calc.daysBetween(s.icuAdmissionDate, s.icuDischargeDate),
  prolongedVentilation: (s) => calc.prolongedVentilation(s.ventilationHours),
  prolongedIcuStay: (s) => calc.prolongedIcuStay(s.icuLosDays),
  hospitalLosDays: (s) => calc.daysBetween(s.surgeryDate, s.hospitalDischargeDate),
  prolongedLos: (s) => calc.prolongedLos(s.hospitalLosDays),
};

export interface DerivedSuggestion {
  key: string;
  value: unknown;
  /** false when the field is read-only (bmi). */
  editable: boolean;
}

/**
 * Suggestions for every derived field of a section, computed from the current
 * section data plus the root record (for sex-specific ranges). Handlers see the
 * values produced by earlier fields, so chains resolve (TRV -> TR gradient ->
 * PASP -> PH severity).
 */
export function deriveSection(
  sectionId: SectionId,
  sectionData: Record<string, any>,
  rootData: Record<string, any>,
): Record<string, DerivedSuggestion> {
  const suggestions: Record<string, DerivedSuggestion> = {};
  const working = { ...(sectionData ?? {}) };
  for (const field of fieldsOf(sectionId)) {
    if (!field.derived) continue;
    const handler = DERIVED_HANDLERS[field.derived];
    if (!handler) continue;
    const existing = working[field.key];
    const userSet = existing !== null && existing !== undefined && existing !== "";
    if (field.autoEditable !== false && userSet) {
      // Editable field already answered by the clerk: keep their value, but
      // make it visible to later handlers (e.g. a manual PASP still classifies PH).
      suggestions[field.key] = { key: field.key, value: existing, editable: true };
      continue;
    }
    const value = handler(working, rootData ?? {});
    if (value === null || value === undefined) continue;
    working[field.key] = value;
    suggestions[field.key] = { key: field.key, value, editable: field.autoEditable !== false };
  }
  return suggestions;
}

/**
 * Applies derived suggestions to a section copy. Editable derived fields keep a
 * user-set value; read-only fields are always overwritten.
 */
export function applyDerived(
  sectionId: SectionId,
  sectionData: Record<string, any>,
  rootData: Record<string, any>,
): { data: Record<string, any>; changed: string[] } {
  const data = { ...(sectionData ?? {}) };
  const changed: string[] = [];
  for (const field of fieldsOf(sectionId)) {
    if (!field.derived) continue;
    const handler = DERIVED_HANDLERS[field.derived];
    if (!handler) continue;
    const existing = data[field.key];
    const userSet = existing !== null && existing !== undefined && existing !== "";
    if (field.autoEditable !== false && userSet) continue;
    const value = handler(data, rootData ?? {});
    if (value === null || value === undefined) continue;
    if (JSON.stringify(existing) !== JSON.stringify(value)) {
      data[field.key] = value;
      changed.push(field.key);
    }
  }
  return { data, changed };
}