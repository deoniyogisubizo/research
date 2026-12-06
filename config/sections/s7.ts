import type { SectionDef } from "../types";

const DATE_HINT = "Example: January 7, 2019";

export const s7: SectionDef = {
  id: "s7",
  num: 7,
  title: "Postoperative Course",
  dataKey: "s7_postop",
  fields: [
    { key: "icuAdmissionDate", q: 106, label: "ICU admission date", kind: "date", helpText: DATE_HINT },
    { key: "ventilationHours", q: 107, label: "Duration of mechanical ventilation", kind: "number", unit: "h", min: 0, max: 2000, step: 0.1 },
    { key: "reintubation", q: 108, label: "Reintubation", kind: "boolean" },
    { key: "tracheostomy", q: 109, label: "Tracheostomy", kind: "boolean" },
    { key: "inotropeHours", q: 110, label: "Inotrope duration", kind: "number", unit: "h", min: 0, max: 2000, step: 0.1 },
    {
      key: "maxVis24h",
      q: 111,
      label:
        "Maximum Vasoactive-Inotropic Score (VIS) in the first 24 h : Dopamine + Dobutamine + 10×Milrinone + 100×Epinephrine + 100×Norepinephrine + 10,000×Vasopressin",
      kind: "number",
      min: 0,
      max: 500,
      step: 0.1,
    },
    {
      key: "lactate",
      q: 112,
      label: "Lactate",
      kind: "group",
      subFields: [
        { key: "arrival", q: 112, label: "Lactate: arrival", kind: "number", unit: "mmol/L", min: 0.2, max: 40, step: 0.1 },
        { key: "at6h", q: 112, label: "Lactate: 6 h", kind: "number", unit: "mmol/L", min: 0.2, max: 40, step: 0.1 },
        { key: "at24h", q: 112, label: "Lactate: 24 h", kind: "number", unit: "mmol/L", min: 0.2, max: 40, step: 0.1 },
      ],
    },
    {
      key: "postopVasodilators",
      q: 113,
      label:
        "Postoperative pulmonary vasodilators: Inhaled Nitric Oxide, Inhaled Prostacyclins (Epoprostenol / iEPO, Iloprost, Treprostinil), Inhaled or Intravenous Milrinone (iMIL), Oral Sildenafil",
      kind: "boolean",
    },
    { key: "chestDrain24h", q: 114, label: "Chest drain output in first 24 h", kind: "number", unit: "mL", min: 0, max: 5000 },
    {
      key: "lcos",
      q: 115,
      label:
        "Low cardiac output syndrome: Need for ≥2 inotropes or mechanical support for >24 h, cardiac index <2.2 L/min/m², or lactate >2 mmol/L with hypotension",
      kind: "boolean",
    },
    {
      key: "rvFailure",
      q: 116,
      label:
        "RV failure: Clinical/echo RV dysfunction requiring inotropes, inhaled/IV pulmonary vasodilators, or mechanical support",
      kind: "boolean",
    },
    {
      key: "phCrisis",
      q: 117,
      label:
        "Pulmonary hypertensive crisis: Acute rise in PAP with systemic hypotension/desaturation requiring treatment",
      kind: "boolean",
    },
    {
      key: "arrhythmias",
      q: 118,
      label: "Arrhythmias: New AF/flutter, ventricular arrhythmia, heart block requiring pacing",
      kind: "boolean",
    },
    {
      key: "aki",
      q: 119,
      label:
        "AKI: increase in serum creatinine (SCr) by ≥ 0.3 mg/dL (≥ 26.5 µmol/L) within 48 hours, OR increase in SCr to ≥ 1.5 times baseline or urine volume < 0.5 mL/kg/h for 6 hours",
      kind: "boolean",
    },
    { key: "reExploration", q: 120, label: "Re-exploration: Return to theatre for bleeding/tamponade", kind: "boolean" },
    { key: "tamponadeReExploration", q: 121, label: "Pericardial effusion/Temponade requiring re-exploration", kind: "boolean" },
    {
      key: "strokeTia",
      q: 122,
      label: "Stroke/TIA: New focal neurological deficit confirmed clinically or by imaging",
      kind: "boolean",
    },
    {
      key: "infection",
      q: 123,
      label: "Infection: Surgical site infection (CDC criteria), pneumonia, sepsis",
      kind: "checkbox",
      exclusiveOption: "None",
      options: [
        { value: "Pneumonia", label: "Pneumonia" },
        { value: "Sternal wound infection", label: "Sternal wound infection" },
        { value: "Sepsis", label: "Sepsis" },
        { value: "Prosthetic valve endocarditis", label: "Prosthetic valve endocarditis" },
        { value: "None", label: "None" },
      ],
    },
    { key: "icuDischargeDate", q: 124, label: "ICU Discharge date", kind: "date", helpText: DATE_HINT },
    {
      key: "icuLosDays",
      q: 125,
      label: "ICU length of stay (days)",
      kind: "number",
      min: 0,
      max: 400,
    },
    {
      key: "prolongedVentilation",
      q: 126,
      label: "Prolonged ventilation: any postoperative mechanical ventilation lasting more than 24 hrs",
      kind: "boolean",
    },
    {
      key: "prolongedIcuStay",
      q: 127,
      label: "Prolonged ICU stay: any pospoerative ICU stay lasting more than 3 days",
      kind: "boolean",
    },
    {
      key: "consolidatedComplications",
      q: 128,
      label: "Consolidated List of Postoperative complications",
      kind: "checkbox",
      other: true,
      options: [
        { value: "Low cardiac output syndrome", label: "Low cardiac output syndrome" },
        { value: "RV failure", label: "RV failure" },
        { value: "Pulmonary hypertensive crisis", label: "Pulmonary hypertensive crisis" },
        { value: "New AF/flutter", label: "New AF/flutter" },
        { value: "Ventricular arrhythmia / cardiac arrest", label: "Ventricular arrhythmia / cardiac arrest" },
        {
          value: "Heart block requiring pacing (temporary/permanent)",
          label: "Heart block requiring pacing (temporary/permanent)",
        },
        { value: "Re-exploration for bleeding/tamponade", label: "Re-exploration for bleeding/tamponade" },
        { value: "AKI (KDIGO stage 1/2/3); dialysis", label: "AKI (KDIGO stage 1/2/3); dialysis" },
        { value: "Stroke / TIA", label: "Stroke / TIA" },
        { value: "Delirium", label: "Delirium" },
        { value: "Pneumonia / respiratory failure", label: "Pneumonia / respiratory failure" },
        { value: "Pleural effusion requiring drainage", label: "Pleural effusion requiring drainage" },
        {
          value: "Surgical site infection (superficial/deep/mediastinitis)",
          label: "Surgical site infection (superficial/deep/mediastinitis)",
        },
        { value: "Sepsis", label: "Sepsis" },
        { value: "Prosthetic valve thrombosis / embolism", label: "Prosthetic valve thrombosis / embolism" },
        { value: "Major bleeding on anticoagulation", label: "Major bleeding on anticoagulation" },
        { value: "Multiorgan failure", label: "Multiorgan failure" },
      ],
    },
  ],
};