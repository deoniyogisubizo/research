import type { SectionDef } from "../types";

const DATE_HINT = "Example: January 7, 2019";

export const s8: SectionDef = {
  id: "s8",
  num: 8,
  title: "Discharge data",
  dataKey: "s8_discharge",
  fields: [
    { key: "hospitalDischargeDate", q: 129, label: "Hospital Discharge date", kind: "date", helpText: DATE_HINT },
    {
      key: "hospitalLosDays",
      q: 130,
      label: "Hospital LOS (days after surgery)",
      kind: "number",
      min: 0,
      max: 500,
    },
    {
      key: "prolongedLos",
      q: 131,
      label:
        "Prolonged postoperative length of stay (PLOS): Total Postoperative Hospital Stay greater than 14 days following surgery",
      kind: "boolean",
    },
    {
      key: "dischargeStatus",
      q: 132,
      label: "Status at the time of discharge",
      kind: "radio",
      required: true,
      stacked: true,
      options: [
        { value: "Alive", label: "Alive" },
        { value: "Died in hospital", label: "Died in hospital" },
      ],
    },
    { key: "hospitalDeathDate", q: 133, label: "Date of hospital death", kind: "date", helpText: DATE_HINT },
    {
      key: "hospitalDeathCause",
      q: 134,
      label: "Cause of hospital death",
      kind: "checkbox",
      other: true,
      options: [
        { value: "LCOS/RV failure", label: "LCOS/RV failure" },
        { value: "Bleeding", label: "Bleeding" },
        { value: "Sepsis", label: "Sepsis" },
        { value: "Arrhythmia", label: "Arrhythmia" },
        { value: "Stroke", label: "Stroke" },
        { value: "Multiorgan failure", label: "Multiorgan failure" },
      ],
    },
    {
      key: "dischargePasp",
      q: 135,
      label: "Discharge TTE: PASP",
      kind: "number",
      unit: "mmHg",
      min: 10,
      max: 200,
      step: 0.1,
    },
    { key: "dischargeLvef", q: 136, label: "LVEF", kind: "number", unit: "%", min: 5, max: 80, step: 0.1 },
    { key: "dischargeTapse", q: 137, label: "TAPSE", kind: "number", unit: "mm", min: 3, max: 40, step: 0.1 },
    {
      key: "residualValveDysfunction",
      q: 138,
      label: "Residual valve dysfunction; paravalvular leak",
      kind: "boolean",
    },
    {
      key: "dischargeRhythm",
      q: 139,
      label: "Discharge rhythm",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Sinus", label: "Sinus" },
        { value: "AF", label: "AF" },
        { value: "Paced", label: "Paced" },
      ],
    },
    {
      key: "dischargeNyha",
      q: 140,
      label: "Discharge NYHA class",
      kind: "radio",
      stacked: true,
      options: [
        { value: "I", label: "I" },
        { value: "II", label: "II" },
        { value: "III", label: "III" },
        { value: "IV", label: "IV" },
      ],
    },
  ],
};