import type { FieldDef, SectionDef } from "../types";

const HB_CATEGORIES = [
  { value: "normal", label: "Normal (≥12 g/dL women, ≥13 g/dL men)" },
  { value: "mild", label: "Mild anemia (10–11.9 g/dL women, 10–12.9 g/dL men)" },
  { value: "moderate", label: "Moderate anemia (8–9.9 g/dL)" },
  { value: "severe", label: "Severe anemia (<8 g/dL)" },
];

const HCT_CATEGORIES = [
  { value: "normal", label: "Normal ( Men: 41% – 50%, Women: 36% – 44%)" },
  { value: "low", label: "Low Hematocrit (Anemia) : Men: < 41%, Women: < 36%" },
  { value: "high", label: "High Hematocrit (Erythrocytosis): Men: > 50% , Women: > 44%" },
  { value: "critical", label: "Critical Thresholds : > 60% or < 21%" },
];

const PLATELETS_CATEGORIES = [
  { value: "normal", label: "Normal : 150 - 450 platelets/μL" },
  { value: "thrombocytopenia", label: "Thrombocytopenia: <150 /μL" },
  { value: "thrombocytosis", label: "Thrombocytosis : >450/μL" },
];

const CREATININE_CATEGORIES = [
  { value: "normal", label: "Normal: 60 to 115 μmol/L" },
  { value: "mildly_elevated", label: "Mildly elevated: 111 – 170 µmol/L" },
  { value: "moderately_elevated", label: "Moderately Elevated: 175 – 440 µmol/L" },
  { value: "severely_elevated", label: "Severely Elevated: Above 440 µmol/L" },
];

const UREA_CATEGORIES = [
  { value: "low", label: "Low ( < 2.5)" },
  { value: "normal", label: "Normal (2.5 – 7.5)" },
  { value: "mildly_elevated", label: "Mildly Elevated (7.6 – 15.0)" },
  { value: "markedly_elevated", label: "Markedly Elevated ( > 15.0)" },
  { value: "critical", label: "Critical ( > 35.7)" },
];

const EGFR_CATEGORIES = [
  { value: "normal_or_high", label: "Normal or high (≥ 90)" },
  { value: "mildly_decreased", label: "Mildly decreased (60–89)" },
  { value: "mildly_to_moderately_decreased", label: "Mildly to moderately decreased (45–59)" },
  { value: "moderately_to_severely_decreased", label: "Moderately to severely decreased (30–44)" },
  { value: "severely_decreased", label: "Severely decreased (15–29)" },
  { value: "kidney_failure", label: "Kidney failure (<15)" },
];

const ALBUMIN_CATEGORIES = [
  { value: "marked_hypo", label: "marked hypoalbuminemia (<25 )" },
  { value: "mild_hypo", label: "mild hypoalbuminemia (25 - 35)" },
  { value: "normal", label: "normal albumin (35 - 50 )" },
];

// One question from the PDF: a measured value plus the severity choice listed
// under it. Both parts live in a single card, exactly as printed.
function labPair(
  q: number,
  key: string,
  label: string,
  unit: string,
  min: number,
  max: number,
  step: number,
  categories: FieldDef["options"],
): FieldDef {
  return {
    key,
    q,
    label,
    kind: "group",
    subFields: [
      { key: "value", q, label, kind: "number", unit, min, max, step },
      { key: "category", q, label, kind: "radio", options: categories, stacked: true },
    ],
  };
}

export const s4: SectionDef = {
  id: "s4",
  num: 4,
  title: "Preoperative examination and investigations",
  dataKey: "s4_preop",
  fields: [
    { key: "weightKg", q: 34, label: "Weight", kind: "number", unit: "kg", min: 2, max: 250, step: 0.1 },
    { key: "heightCm", q: 35, label: "Height", kind: "number", unit: "cm", min: 40, max: 220, step: 0.1 },
    { key: "bmi", q: 36, label: "BMI", kind: "number", min: 5, max: 100, step: 0.1 },
    { key: "bloodPressure", q: 37, label: "Blood Pressure", kind: "text", unit: "mmHg" },
    { key: "heartRate", q: 38, label: "Heart Rate", kind: "number", unit: "bpm", min: 20, max: 250 },
    { key: "respiratoryRate", q: 39, label: "Respiratory Rate (RR)", kind: "number", unit: "/min", min: 4, max: 80 },
    { key: "spo2", q: 40, label: "SpO₂ (room air)", kind: "number", unit: "%", min: 50, max: 100 },
    { key: "temperature", q: 41, label: "Temperature", kind: "number", unit: "°C", min: 30, max: 43, step: 0.1 },
    {
      key: "currentSigns",
      q: 42,
      label: "Current Signs",
      kind: "checkbox",
      other: true,
      exclusiveOption: "None",
      options: [
        { value: "Raised JVP", label: "Raised JVP" },
        { value: "RV heave", label: "RV heave" },
        { value: "Hepatomegaly", label: "Hepatomegaly" },
        { value: "Ascites", label: "Ascites" },
        { value: "Peripheral oedema", label: "Peripheral oedema" },
        { value: "Basal crackles", label: "Basal crackles" },
        { value: "Cachexia", label: "Cachexia" },
        { value: "None", label: "None" },
      ],
    },
    {
      key: "ecgRhythm",
      q: 43,
      label: "ECG rhythm",
      kind: "checkbox",
      other: true,
      options: [
        { value: "Sinus", label: "Sinus" },
        { value: "Atrial fibrillation/flutter", label: "Atrial fibrillation/flutter" },
        { value: "RV hypertrophy/strain", label: "RV hypertrophy/strain" },
      ],
    },
    {
      key: "chestXray",
      q: 44,
      label: "Chest X-ray",
      kind: "checkbox",
      other: true,
      options: [
        { value: "Pulmonary congestion", label: "Pulmonary congestion" },
        { value: "Pleural effusion", label: "Pleural effusion" },
        { value: "Prominent PA", label: "Prominent PA" },
        { value: "Cardiomegaly", label: "Cardiomegaly" },
      ],
    },
    labPair(45, "hb", "Hb", "g/dL", 3, 20, 0.1, HB_CATEGORIES),
    labPair(46, "hct", "Hematocrit", "%", 5, 75, 0.1, HCT_CATEGORIES),
    labPair(47, "platelets", "Platelets", "platelets/μL", 5, 1500, 1, PLATELETS_CATEGORIES),
    labPair(48, "creatinine", "Creatinine", "µmol/L", 10, 2000, 1, CREATININE_CATEGORIES),
    labPair(49, "urea", "Urea", "mmol/L", 0.5, 60, 0.1, UREA_CATEGORIES),
    labPair(50, "egfr", "eGFR", "mL/min/1.73 m²", 1, 200, 0.1, EGFR_CATEGORIES),
    labPair(51, "albumin", "Albumin", "g/L", 5, 70, 0.1, ALBUMIN_CATEGORIES),
    {
      key: "urgency",
      q: 52,
      label: "Urgency of Procedure",
      kind: "select",
      options: [
        { value: "Elective", label: "Elective" },
        { value: "Urgent", label: "Urgent" },
        { value: "Emergency", label: "Emergency" },
        { value: "Salvage", label: "Salvage" },
      ],
    },
  ],
};