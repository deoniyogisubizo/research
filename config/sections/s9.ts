import type { SectionDef } from "../types";

const DATE_HINT = "Example: January 7, 2019";

export const s9: SectionDef = {
  id: "s9",
  num: 9,
  title: "30-day follow-up (day 30 ± 5): Phone call",
  dataKey: "s9_followup",
  fields: [
    {
      key: "vitalStatus30d",
      q: 141,
      label: "Vital status",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Alive", label: "Alive" },
        { value: "Deceased", label: "Deceasedd" },
      ],
    },
    { key: "deceasedDate", q: 142, label: "Deceased date", kind: "date", helpText: DATE_HINT },
    {
      key: "placeOfDeath",
      q: 143,
      label: "Place of death",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Hospital", label: "Hospital" },
        { value: "Home", label: "Home" },
      ],
    },
    { key: "causeOfDeath", q: 144, label: "Cause of death", kind: "text" },
    {
      key: "nyha30d",
      q: 145,
      label: "NYHA class",
      kind: "radio",
      stacked: true,
      options: [
        { value: "I", label: "I" },
        { value: "II", label: "II" },
        { value: "III", label: "III" },
        { value: "IV", label: "IV" },
      ],
    },
    {
      key: "readmission30d",
      q: 146,
      label: "30-day readmission since discharge: Any hospital readmission",
      kind: "boolean",
    },
    { key: "readmissionDate", q: 147, label: "Reamission date", kind: "date", helpText: DATE_HINT },
    {
      key: "readmissionCause",
      q: 148,
      label: "Cause of readmission",
      kind: "checkbox",
      other: true,
      options: [
        { value: "Large pericardial effusion/temponade", label: "Large pericardial effusion/temponade" },
        { value: "Infection", label: "Infection" },
        { value: "Valve thrombosis", label: "Valve thrombosis" },
        { value: "Bleeding", label: "Bleeding" },
        { value: "Stroke", label: "Stroke" },
        { value: "Arrhythmia", label: "Arrhythmia" },
      ],
    },
    { key: "reoperation", q: 149, label: "Reoperation/reintervention", kind: "boolean" },
    { key: "inrMonitoring", q: 150, label: "Anticoagulation: INR monitoring done", kind: "boolean" },
    { key: "lastInr", q: 151, label: "Last INR", kind: "number", min: 0.5, max: 10, step: 0.1 },
    {
      key: "inrBarriers",
      q: 152,
      label: "INR monitoring access barriers if not adherent",
      kind: "checkbox",
      other: true,
      options: [
        { value: "Cost", label: "Cost" },
        { value: "Distance", label: "Distance" },
        { value: "Lab availability", label: "Lab availability" },
      ],
    },
    { key: "followupPasp", q: 153, label: "TTE (if clinic visit): PASP", kind: "number", unit: "mmHg", min: 10, max: 200, step: 0.1 },
    { key: "followupTapse", q: 154, label: "TAPSE", kind: "number", unit: "mm", min: 3, max: 40, step: 0.1 },
    { key: "followupLvef", q: 155, label: "LVEF", kind: "number", unit: "%", min: 5, max: 80, step: 0.1 },
    { key: "prosthesisFunction", q: 156, label: "Prosthesis/repair function", kind: "text" },
  ],
};