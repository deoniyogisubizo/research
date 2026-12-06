// Clinical derivations shared by the client (live suggestions while a clerk
// types) and the server (recomputed before every write, so a stale client
// cannot persist inconsistent values).

export type Sex = "Male" | "Female";

export function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computeBmi(weightKg?: number | null, heightCm?: number | null): number | null {
  if (weightKg == null || heightCm == null || heightCm <= 0) return null;
  return round(weightKg / (heightCm / 100) ** 2, 1);
}

export function classifyHb(value?: number | null, sex?: Sex | string | null): string | null {
  if (value == null) return null;
  const normalCutoff = sex === "Female" ? 12 : 13;
  if (value >= normalCutoff) return "normal";
  if (value >= 10) return "mild";
  if (value >= 8) return "moderate";
  return "severe";
}

export function classifyHct(value?: number | null, sex?: Sex | string | null): string | null {
  if (value == null) return null;
  if (value > 60 || value < 21) return "critical";
  if (sex === "Female") {
    if (value > 44) return "high";
    if (value < 36) return "low";
    return "normal";
  }
  if (value > 50) return "high";
  if (value < 41) return "low";
  return "normal";
}

export function classifyPlatelets(value?: number | null): string | null {
  if (value == null) return null;
  if (value < 150) return "thrombocytopenia";
  if (value > 450) return "thrombocytosis";
  return "normal";
}

export function classifyCreatinine(value?: number | null): string | null {
  if (value == null) return null;
  if (value <= 115) return "normal";
  if (value <= 170) return "mildly_elevated";
  if (value <= 440) return "moderately_elevated";
  return "severely_elevated";
}

export function classifyUrea(value?: number | null): string | null {
  if (value == null) return null;
  if (value < 2.5) return "low";
  if (value <= 7.5) return "normal";
  if (value <= 15) return "mildly_elevated";
  if (value <= 35.7) return "markedly_elevated";
  return "critical";
}

export function classifyEgfr(value?: number | null): string | null {
  if (value == null) return null;
  if (value >= 90) return "normal_or_high";
  if (value >= 60) return "mildly_decreased";
  if (value >= 45) return "mildly_to_moderately_decreased";
  if (value >= 30) return "moderately_to_severely_decreased";
  if (value >= 15) return "severely_decreased";
  return "kidney_failure";
}

export function classifyAlbumin(value?: number | null): string | null {
  if (value == null) return null;
  if (value < 25) return "marked_hypo";
  if (value < 35) return "mild_hypo";
  return "normal";
}

export function classifyLvedd(value?: number | null, sex?: Sex | string | null): string | null {
  if (value == null) return null;
  if (sex === "Female") {
    // Normal 38-52, mild 53-56, moderate 57-61, severe >61 mm.
    if (value > 61) return "severely_dilated";
    if (value >= 57) return "moderately_dilated";
    if (value >= 53) return "mildly_dilated";
    return "normal";
  }
  // Normal 42-58, mild 59-63, moderate 64-68, severe >68 mm.
  if (value > 68) return "severely_dilated";
  if (value >= 64) return "moderately_dilated";
  if (value >= 59) return "mildly_dilated";
  return "normal";
}

export function classifyLvesd(value?: number | null): string | null {
  if (value == null) return null;
  if (value <= 40) return "normal";
  if (value <= 54) return "mildly_enlarged";
  if (value <= 65) return "moderately_enlarged";
  return "severely_enlarged";
}

export function classifyLvef(value?: number | null): string | null {
  if (value == null) return null;
  if (value >= 55) return "normal";
  if (value >= 45) return "mildly_reduced";
  if (value >= 30) return "moderately_reduced";
  return "severely_reduced";
}

export function classifyLaSize(valueMm?: number | null, sex?: Sex | string | null): string | null {
  if (valueMm == null) return null;
  // Bands expressed in mm from the questionnaire cm ranges.
  if (sex === "Female") {
    if (valueMm >= 47) return "severely_enlarged";
    if (valueMm >= 43) return "moderately_enlarged";
    if (valueMm >= 39) return "mildly_enlarged";
    return "normal";
  }
  if (valueMm >= 52) return "severely_enlarged";
  if (valueMm >= 47) return "moderately_enlarged";
  if (valueMm >= 41) return "mildly_enlarged";
  return "normal";
}

export function classifyTrv(value?: number | null): string | null {
  if (value == null) return null;
  if (value < 2.8) return "normal";
  if (value <= 3.1) return "mild";
  if (value <= 3.5) return "moderate";
  return "severe";
}

/** PH severity from PASP: None <=35, Mild 36-49, Moderate 50-59, Severe >=60. */
export function classifyPhSeverity(pasp?: number | null): string | null {
  if (pasp == null) return null;
  if (pasp <= 35) return "None";
  if (pasp <= 49) return "Mild";
  if (pasp <= 59) return "Moderate";
  return "Severe";
}

export function computeTrGradient(trv?: number | null): number | null {
  if (trv == null) return null;
  return round(4 * trv * trv, 0);
}

export function computePasp(trGradient?: number | null, rap?: number | null): number | null {
  if (trGradient == null || rap == null) return null;
  return round(trGradient + rap, 0);
}

export function classifyCpbMinutes(minutes?: number | null): string | null {
  if (minutes == null) return null;
  if (minutes < 60) return "Short/Low-Risk (<60 minutes)";
  if (minutes < 120) return "Moderate Duration (60 to 120)";
  if (minutes < 180) return "Extended/Intermediate (120 to 180)";
  return "Prolonged (>180)";
}

export function classifyCrossClampMinutes(minutes?: number | null): string | null {
  if (minutes == null) return null;
  if (minutes <= 60) return "Short/Low Risk <=60 minutes";
  if (minutes <= 90) return "Intermediate Risk 60-90";
  return "Prolonged/High Risk >90";
}

export interface VisInputs {
  dopamine?: number | null;
  dobutamine?: number | null;
  milrinone?: number | null;
  epinephrine?: number | null;
  norepinephrine?: number | null;
  vasopressin?: number | null;
}

export function computeVis(inputs: VisInputs): number | null {
  const dopamine = inputs.dopamine ?? 0;
  const dobutamine = inputs.dobutamine ?? 0;
  const milrinone = inputs.milrinone ?? 0;
  const epinephrine = inputs.epinephrine ?? 0;
  const norepinephrine = inputs.norepinephrine ?? 0;
  const vasopressin = inputs.vasopressin ?? 0;
  const any =
    dopamine || dobutamine || milrinone || epinephrine || norepinephrine || vasopressin;
  if (!any) return null;
  return round(
    dopamine + dobutamine + 10 * milrinone + 100 * epinephrine + 100 * norepinephrine + 10000 * vasopressin,
    1,
  );
}

export function classifyVis(score?: number | null): string | null {
  if (score == null) return null;
  if (score < 10) return "Low";
  if (score < 20) return "Moderate";
  return "High";
}

/** Estimated RAP from IVC diameter (mm) and inspiratory collapse (%). */
export function autoRap(ivcDiameterMm?: number | null, collapsePercent?: number | null): number | null {
  if (ivcDiameterMm == null || collapsePercent == null) return null;
  const smallIvc = ivcDiameterMm <= 21;
  const collapses = collapsePercent > 50;
  if (smallIvc && collapses) return 3;
  if (smallIvc && !collapses) return 8;
  if (!smallIvc && collapses) return 8;
  return 15;
}

/** Calendar days between two dates; null when the end date precedes the start. */
export function daysBetween(start?: Date | string | null, end?: Date | string | null): number | null {
  if (!start || !end) return null;
  const from = new Date(start).getTime();
  const to = new Date(end).getTime();
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  return Math.floor((to - from) / 86_400_000);
}

export function prolongedVentilation(hours?: number | null): boolean | null {
  if (hours == null) return null;
  return hours > 24;
}

export function prolongedIcuStay(days?: number | null): boolean | null {
  if (days == null) return null;
  return days > 3;
}

export function prolongedLos(days?: number | null): boolean | null {
  if (days == null) return null;
  return days > 14;
}

/** Count of distinct valve groups replaced/repaired (MV, AV, TV). */
export function suggestValvesOperated(procedures?: string[] | null): number | null {
  if (!procedures || procedures.length === 0) return null;
  let count = 0;
  if (procedures.some((p) => p.startsWith("MV"))) count += 1;
  if (procedures.some((p) => p.startsWith("AV"))) count += 1;
  if (procedures.some((p) => p.startsWith("TV"))) count += 1;
  if (count === 0) return null;
  return Math.min(count, 3);
}