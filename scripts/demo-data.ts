// Deterministic generator for 30 believable demo patients: Rwandan names,
// districts, MRNs, varied PH severity and internally consistent dates and
// outcomes. Every record is flagged isDemo so it can be removed in one command.

export interface DemoRecord {
  clientId: string;
  mrn: string;
  data: Record<string, any>;
}

function mulberry32(seed: number) {
  let a = seed;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MALE_FIRST = [
  "Jean Claude", "Emmanuel", "Patrick", "Innocent", "Alain", "Thierry", "Vincent", "Eric",
  "Fabrice", "Aimable", "Olivier", "Ferdinand", "Claude", "Gaspard", "Gilbert",
];
const FEMALE_FIRST = [
  "Chantal", "Marie Grace", "Aline", "Claudine", "Divine", "Josiane", "Immaculee", "Angele",
  "Solange", "Beatrice", "Jeanne", "Yvonne", "Consolatrice", "Denise", "Goretti",
];
const LAST_NAMES = [
  "Mugabo", "Uwase", "Niyonzima", "Ingabire", "Habimana", "Mukamana", "Nshutiye", "Byukusenge",
  "Rwigema", "Gatete", "Kagabo", "Nsengimana", "Uwimana", "Munyaneza", "Bizimana", "Karenzi",
  "Twagirimana", "Mudahogora", "Sibomana", "Nkurunziza", "Iradukunda", "Bukuru", "Cyiza",
  "Hakizimana", "Mwiza", "Rukundo", "Sinzinkayo", "Tuyishime",
];
const DISTRICTS: Record<string, string[]> = {
  Kigali: ["Gasabo", "Kicukiro", "Nyarugenge"],
  Northern: ["Musanze", "Burera", "Gicumbi"],
  Southern: ["Huye", "Nyanza", "Muhanga"],
  Eastern: ["Rwamagana", "Nyagatare", "Kayonza"],
  Western: ["Rubavu", "Karongi", "Nyamasheke"],
  Foreign: ["Goma", "Kampala", "Bujumbura"],
};

function pick<T>(random: () => number, list: T[]): T {
  return list[Math.floor(random() * list.length)];
}

function pickWeighted<T>(random: () => number, entries: [T, number][]): T {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[0][0];
}

function subset<T>(random: () => number, list: T[], min: number, max: number): T[] {
  const count = min + Math.floor(random() * (max - min + 1));
  const copy = [...list];
  const result: T[] = [];
  for (let i = 0; i < count && copy.length > 0; i += 1) {
    const index = Math.floor(random() * copy.length);
    result.push(copy.splice(index, 1)[0]);
  }
  return result;
}

function between(random: () => number, min: number, max: number, decimals = 0): number {
  const value = min + random() * (max - min);
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

const PH_CLASSES: [string, number][] = [
  ["None", 3],
  ["Mild", 5],
  ["Moderate", 6],
  ["Severe", 5],
];

const PH_PASP_TARGET: Record<string, [number, number]> = {
  None: [18, 32],
  Mild: [36, 48],
  Moderate: [50, 58],
  Severe: [62, 96],
};

export function generateDemoPatients(count = 30, seed = 20261205): DemoRecord[] {
  const random = mulberry32(seed);
  const records: DemoRecord[] = [];
  const today = new Date();

  for (let index = 0; index < count; index += 1) {
    const clientId = `demo-${seed}-${index}`;
    const mrn = `RHD${String(index + 1).padStart(3, "0")}`;
    const female = random() < 0.58;
    const sex = female ? "Female" : "Male";
    const age = between(random, 12, 74);
    const firstName = pick(random, female ? FEMALE_FIRST : MALE_FIRST);
    const names = `${pick(random, LAST_NAMES)} ${firstName}`.toUpperCase();
    const phone = `07${Math.floor(random() * 9) + 2}${between(random, 1000000, 9999999)}`.slice(0, 10);

    const residence = pickWeighted(random, [
      ["Kigali", 9],
      ["Southern", 4],
      ["Northern", 3],
      ["Eastern", 3],
      ["Western", 3],
      ["Foreign", 1],
    ] as [string, number][]);
    const residenceType = random() < 0.62 ? "Urban" : "Rural";
    const insurance = pickWeighted(random, [
      ["Mutuelle de Sante", 12],
      ["RSSB/RAMA", 5],
      ["MMI", 2],
      ["Private/Other", 2],
      ["None", 3],
    ] as [string, number][]);
    const maritalStatus = pickWeighted(random, [
      ["Married", 8],
      ["Single", 6],
      ["Widowed", 2],
      ["Divorced", 1],
    ] as [string, number][]);
    const occupation = pickWeighted(random, [
      ["Labor", 6],
      ["Formal employment", 5],
      ["Self-employed/small business", 6],
      ["Student", 2],
      ["Unemployed/unable to work due to illness", 2],
    ] as [string, number][]);

    // Pulmonary hypertension severity drives echo, operative and outcome data.
    const phClass = pickWeighted(random, PH_CLASSES);
    const [paspMin, paspMax] = PH_PASP_TARGET[phClass];
    const pasp = between(random, paspMin, paspMax);
    const rap = pick(random, [3, 8, 15]);
    const trv = Math.round(Math.sqrt(Math.max((pasp - rap) / 4, 1)) * 100) / 100;
    const trGradient = Math.round(4 * trv * trv);

    const aorticInvolvement = random() < 0.35;
    const tricuspidRepair = random() < 0.3;

    const surgeryDate = shiftDays(today, -Math.floor(between(random, 25, 420)));
    const icuAdmissionDate = shiftDays(surgeryDate, random() < 0.7 ? 0 : 1);
    const ventilationHours = between(random, 4, phClass === "Severe" ? 96 : 40, 1);
    const diedInHospital = random() < (phClass === "Severe" ? 0.22 : phClass === "Moderate" ? 0.1 : 0.04);
    const icuStayDays = between(random, 1, phClass === "Severe" ? 12 : 6);
    // A death in hospital ends both the ICU and hospital stays on that date.
    const hospitalDeathDate = diedInHospital
      ? shiftDays(icuAdmissionDate, between(random, 1, Math.max(2, icuStayDays)))
      : null;
    const icuDischargeDate = diedInHospital ? hospitalDeathDate! : shiftDays(icuAdmissionDate, icuStayDays);
    const hospitalDischargeDate = diedInHospital
      ? hospitalDeathDate!
      : shiftDays(icuDischargeDate, between(random, 2, 16));

    const procedures = ["MV replacement"];
    if (aorticInvolvement) procedures.push(random() < 0.6 ? "AV replacement" : "AV repair");
    if (tricuspidRepair) procedures.push("TV repair (De Vega, Ring, Other)");
    if (random() < 0.2) procedures.push("LA appendage ligation/excision");

    const mechanicalValves = procedures
      .filter((p) => p.endsWith("replacement"))
      .map((p) => {
        const position = p.startsWith("MV") ? "Mitral" : "Aortic";
        const brand = pick(random, ["Carbomedics", "St Jude", "On-X"]);
        const size = pick(
          random,
          position === "Mitral"
            ? brand === "Carbomedics"
              ? [25, 27, 29, 31, 33, 35]
              : brand === "St Jude"
                ? [19, 21, 23, 25, 27, 29, 31, 33]
                : [23, 25, 27, 29, 31, 33]
            : brand === "Carbomedics"
              ? [17, 19, 21, 23, 25]
              : brand === "St Jude"
                ? [17, 19, 21, 23, 25, 27]
                : [17, 19, 21, 23, 25, 27, 29, 31, 33],
        );
        return `${position} ${brand} ${size} mm`;
      });
    const mechanicalValve = mechanicalValves.length > 0 ? mechanicalValves[0] : null;

    const weight = between(random, 38, 92, 1);
    const height = between(random, 148, 182, 1);
    const hb = between(random, 7.2, 15.6, 1);
    const hct = Math.round(hb * between(random, 2.8, 3.2) * 10) / 10;
    const platelets = between(random, 90, 460);
    const creatinine = between(random, 48, 220);
    const urea = between(random, 2, 18, 1);
    const egfr = between(random, 25, 118);
    const albumin = between(random, 22, 47, 1);
    const lvef = between(random, phClass === "Severe" ? 24 : 35, 62, 1);
    const nyhaPreop = phClass === "Severe" ? pick(random, ["III", "IV"]) : phClass === "Moderate" ? pick(random, ["II", "III", "III"]) : pick(random, ["I", "II", "II"]);

    const icuLos = Math.max(1, Math.round((icuDischargeDate.getTime() - icuAdmissionDate.getTime()) / 86400000));
    const hospitalLos = Math.max(1, Math.round((hospitalDischargeDate.getTime() - surgeryDate.getTime()) / 86400000));

    const cpbMinutes = between(random, 55, 240);
    const crossClampMinutes = Math.round(cpbMinutes * between(random, 0.5, 0.75));

    const lcos = random() < (phClass === "Severe" ? 0.42 : phClass === "Moderate" ? 0.22 : 0.08);
    const rvFailure = random() < (phClass === "Severe" ? 0.5 : phClass === "Moderate" ? 0.2 : 0.05);
    const phCrisis = random() < (phClass === "Severe" ? 0.3 : phClass === "Moderate" ? 0.08 : 0.02);
    const arrhythmias = random() < 0.25;
    const aki = random() < (phClass === "Severe" ? 0.35 : 0.12);
    const reExploration = random() < 0.08;
    const strokeTia = random() < 0.04;
    const infectionTypes = subset(random, ["Pneumonia", "Sternal wound infection", "Sepsis"], 0, phClass === "Severe" ? 2 : 1);

    const consolidated: string[] = [];
    if (lcos) consolidated.push("Low cardiac output syndrome");
    if (rvFailure) consolidated.push("RV failure");
    if (phCrisis) consolidated.push("Pulmonary hypertensive crisis");
    if (arrhythmias) consolidated.push("New AF/flutter");
    if (aki) consolidated.push("AKI (KDIGO stage 1/2/3), dialysis");
    if (reExploration) consolidated.push("Re-exploration for bleeding/tamponade");
    if (strokeTia) consolidated.push("Stroke/TIA");
    if (infectionTypes.includes("Pneumonia")) consolidated.push("Pneumonia/respiratory failure");
    if (infectionTypes.includes("Sepsis")) consolidated.push("Sepsis");

    const followupDeceased = random() < (diedInHospital ? 0 : phClass === "Severe" ? 0.1 : 0.02);
    const readmission = random() < 0.12;
    const inrMonitoring = mechanicalValves.length > 0 ? random() < 0.82 : false;
    const hasClinicVisit = random() < 0.55;

    const data: Record<string, any> = {
      identification: {
        names,
        phone,
        age,
        sex,
      },
      s1_sociodemographic: {
        residence,
        residenceType,
        insurance,
        maritalStatus,
        occupation,
      },
      s2_rhdHistory: {
        ageAtDiagnosis: age < 18 ? "Young Age (<18 years)" : age < 40 ? "Younger Adults (18-39)" : age < 60 ? "Middle-Aged Adults (40-59)" : "Elderly Adults (60-74)",
        symptomOnset: pick(random, [
          "Acute/Subacute: <1 month",
          "Early Chronic: 1 to 6 months",
          "Established Chronic: 6 to 12 months",
          "Long standing chronic: >12 months",
          "Long standing chronic: >12 months",
        ]),
        firstFacility: pickWeighted(random, [
          ["Health centre", 6],
          ["District Hospital", 4],
          ["Referral Hospital", 2],
          ["King Faisal Hospital", 1],
          ["Private Clinic", 1],
          ["Traditional healer", 1],
        ] as [string, number][]),
        timeToFirstVisit: pick(random, ["<1 week", "1-4 weeks", "1-3 months", "3-6 months", "6-12 months", ">12 months"]),
        timeVisitToDiagnosis: pick(random, ["Same visit", "<1 month", "1-3 months", "3-6 months", ">12 months"]),
        timeDiagnosisToDecision: pick(random, ["<1 month", "1-3 months", "3-6 months", "6-12 months", "1-2 years", ">2 years"]),
        rhdDuration: pick(random, ["<6 months", "6-12 months", "1-2 years", "2-5 years", ">5 years", ">5 years"]),
        acuteRheumaticFever: pickWeighted(random, [
          ["Yes, documented", 3],
          ["Suspected (not documented)", 4],
          ["No", 4],
          ["Unknown", 2],
        ] as [string, number][]),
        secondaryProphylaxis: pickWeighted(random, [
          ["Regular (monthly injections documented)", 3],
          ["Irregular (missed doses)", 5],
          ["Never received", 5],
          ["Unknown", 2],
        ] as [string, number][]),
        previousIntervention: random() < 0.12 ? ["Balloon mitral valvotomy"] : ["None"],
        waitingListMonths: between(random, 1, 30),
        hfHospitalisations12m: between(random, 0, 3),
        nyhaPreop,
        currentSymptoms: subset(
          random,
          ["Exertional dyspnoea", "Orthopnoea", "Paroxysmal nocturnal dysnea", "Palpitations", "Syncope", "Hemoptysis", "Chest pain"],
          1,
          4,
        ),
        strokeHistory: random() < 0.05,
        endocarditisHistory: random() < 0.04,
        atrialFibrillation: random() < 0.3,
      },
      s3_comorbidities: {
        comorbidities: random() < 0.55
          ? subset(random, ["Hypertension", "Diabetes", "CKD", "Chronic lung disease/COPD/asthma", "Previous or current TB", "HIV", "Anaemia", "Thyroid disease"], 1, 2)
          : ["None"],
        smoking: pickWeighted(random, [["Never", 10], ["Former", 3], ["Current", 2]] as [string, number][]),
        alcohol: random() < 0.22,
        currentMedications: subset(
          random,
          ["Loop diuretic (Furosemide/Lasix)", "Spironolactone", "Beta-blocker", "Digoxin", "ACEi/ARB", "Warfarin", "Aspirin", "Sildenafil/other pulmonary vasodilator", "Benzathine penicillin"],
          1,
          4,
        ),
      },
      s4_preop: {
        weightKg: weight,
        heightCm: height,
        bmi: Math.round((weight / (height / 100) ** 2) * 10) / 10,
        bloodPressure: `${between(random, 95, 145)}/${between(random, 60, 95)}`,
        heartRate: between(random, 62, 118),
        respiratoryRate: between(random, 14, 28),
        spo2: between(random, phClass === "Severe" ? 86 : 92, 99),
        temperature: between(random, 36, 37.4, 1),
        currentSigns: subset(
          random,
          ["Raised JVP", "RV heave", "Hepatomegaly", "Ascites", "Peripheral oedema", "Basal crackles", "Cachexia"],
          0,
          3,
        ),
        ecgRhythm: random() < 0.3 ? ["Atrial fibrillation/flutter"] : ["Sinus"],
        chestXray: subset(random, ["Pulmonary congestion", "Pleural effusion", "Prominent PA", "Cardiomegaly"], 1, 3),
        hb: { value: hb, category: hb < 8 ? "severe" : hb < 10 ? "moderate" : hb < (female ? 12 : 13) ? "mild" : "normal" },
        hct: {
          value: hct,
          category:
            hct > 60 || hct < 21
              ? "critical"
              : hct < (female ? 36 : 41)
                ? "low"
                : hct > (female ? 44 : 50)
                  ? "high"
                  : "normal",
        },
        platelets: {
          value: platelets,
          category: platelets < 150 ? "thrombocytopenia" : platelets > 450 ? "thrombocytosis" : "normal",
        },
        creatinine: {
          value: creatinine,
          category:
            creatinine > 440
              ? "severely_elevated"
              : creatinine >= 175
                ? "moderately_elevated"
                : creatinine >= 111
                  ? "mildly_elevated"
                  : "normal",
        },
        urea: {
          value: urea,
          category:
            urea > 35.7
              ? "critical"
              : urea > 15
                ? "markedly_elevated"
                : urea > 7.5
                  ? "mildly_elevated"
                  : urea < 2.5
                    ? "low"
                    : "normal",
        },
        egfr: {
          value: egfr,
          category:
            egfr < 15
              ? "kidney_failure"
              : egfr < 30
                ? "severely_decreased"
                : egfr < 45
                  ? "moderately_to_severely_decreased"
                  : egfr < 60
                    ? "mildly_to_moderately_decreased"
                    : egfr < 90
                      ? "mildly_decreased"
                      : "normal_or_high",
        },
        albumin: { value: albumin, category: albumin < 25 ? "marked_hypo" : albumin < 35 ? "mild_hypo" : "normal" },
        urgency: pickWeighted(random, [["Elective", 10], ["Urgent", 3], ["Emergency", 1], ["Salvage", 0.5]] as [string, number][]),
      },
      s5_echo: {
        msSeverity: pick(random, ["Moderate MS", "Severe MS", "Mild MS", "Severe MS"]),
        mva: between(random, 0.7, 1.9, 2),
        mitralMeanGradient: between(random, 4, 16, 1),
        mrSeverity: pick(random, ["None", "Mild", "Moderate", "Moderate to Severe"]),
        asSeverity: aorticInvolvement ? pick(random, ["Mild AS", "Moderate AS", "None"]) : "None",
        ava: between(random, 0.9, 3.6, 2),
        aorticMeanGradient: between(random, 5, 45, 1),
        aorticVmax: between(random, 1.5, 4.4, 1),
        arSeverity: pick(random, ["None", "Mild AR", "Moderate AR", "Severe AR"]),
        trType: phClass === "None" ? ["Mild TR"] : subset(random, ["Mild TR", "Moderate TR", "Severe TR", "Functional (secondary to PH/RV dilation)"], 1, 3),
        tricuspidAnnulus: between(random, 28, 48, 1),
        tsSeverity: pick(random, ["None", "None", "None", "Mild"]),
        lveddCategory: pick(random, ["normal", "mildly_dilated", "moderately_dilated"]),
        lvedd: between(random, 36, 72, 1),
        lvesdCategory: pick(random, ["normal", "mildly_enlarged", "moderately_enlarged"]),
        lvesd: between(random, 24, 68, 1),
        lvefCategory:
          lvef >= 55 ? "normal" : lvef >= 45 ? "mildly_reduced" : lvef >= 30 ? "moderately_reduced" : "severely_reduced",
        lvefSimpson: lvef,
        laSizeCategory: pick(random, ["normal", "mildly_enlarged", "moderately_enlarged"]),
        laDiameter: between(random, 34, 58, 1),
        lavi: between(random, 22, 88, 1),
        laThrombus: random() < 0.07,
        tapse: between(random, phClass === "Severe" ? 9 : 12, 24, 1),
        pericardialEffusion: pick(random, ["None", "None", "Small", "Moderate"]),
        trv: trv < 2.8 ? "Normal" : trv <= 3.1 ? "Mild" : trv <= 3.5 ? "Moderate" : "Severe",
        trGradient,
        ivcDiameter: between(random, 13, 24, 1),
        rap,
        pasp: Math.round(pasp),
        paDiameter: between(random, 20, 40, 1),
        rvotAccelTime: between(random, 60, 145),
        phSeverity: phClass,
      },
      s6_intraop: {
        surgeryDate: isoDate(surgeryDate),
        procedures,
        valvesOperated: procedures.length,
        mechanicalValve,
        cpbMinutes,
        cpbCategory:
          cpbMinutes < 60
            ? "Short / Low-Risk Duration (< 60 minutes)"
            : cpbMinutes <= 120
              ? "Moderate Duration (60 to 120 minutes)"
              : cpbMinutes <= 180
                ? "Extended / Intermediate Duration (120 to 180 minutes)"
                : "Prolonged CPB Time (> 180 minutes)",
        crossClampMinutes,
        crossClampCategory:
          crossClampMinutes <= 60
            ? "Short / Low Risk: ≤ 60 minutes"
            : crossClampMinutes <= 90
              ? "Intermediate Risk: 60–90 minutes"
              : "Prolonged / High Risk: > 90 minutes",
        cpbTemperature: pick(random, [
          "Normothermic ~36°C to 37°C (no systemic cooling)",
          "Normothermic ~36°C to 37°C (no systemic cooling)",
          "Mild Hypothermia: ~32°C to 35°C",
        ]),
        difficultWeaning: phClass === "Severe" && random() < 0.3,
        intraopInotropes: random() < 0.15 ? ["None"] : subset(random, ["Adrenaline", "Noradrenaline", "Dobutamine", "Milrinone", "Dopamine"], 1, 3),
        intraopVasodilators: phClass === "None" ? ["None"] : subset(random, ["Inhaled nitric oxide", "Sildenafil", "Milrinone"], 1, 2),
        visAdmissionCategory: pickWeighted(random, [
          ["Low Support / Mild Intensity: VIS < 10", 8],
          ["Moderate Support: VIS 10 to 20", 5],
          ["High Support / Severe Intensity: VIS ≥ 20", 2],
        ] as [string, number][]),
        mechanicalSupport: random() < 0.06 ? ["IABP"] : ["None"],
        prbc: pickWeighted(random, [
          ["Non-transfused: 0 units", 5],
          ["Low-volume / Restrictive (< 1 to 2 units)", 5],
          ["Moderate-to-High volume (≥ 2 to 3 units)", 3],
          ["Massive Transfusion Protocol (MTP): ≥ 10 units of PRBCs within 24 hours (or ≥ 4 units in 1 hour)", 1],
        ] as [string, number][]),
        ffp: pick(random, [
          "Non - transfused : 0 units",
          "Non - transfused : 0 units",
          "Low/Moderate volume: 1 to 4 units of FFP",
        ]),
        plateletsUnits: random() < 0.3 ? between(random, 1, 6) : 0,
        cryoUnits: random() < 0.2 ? between(random, 2, 10) : 0,
        postCpbTee: {
          residualLesion: random() < 0.25 ? "Mild residual mitral regurgitation" : "None",
          rvFunction: phClass === "Severe" ? ["Moderate dysfunction"] : ["Normal", "Mild dysfunction"],
        },
        intraopComplications: random() < 0.12 ? subset(random, ["Arrhythmia", "Major bleeding/Difficult Hemostasis"], 1, 2) : ["None"],
      },
      s7_postop: {
        icuAdmissionDate: isoDate(icuAdmissionDate),
        ventilationHours,
        reintubation: random() < 0.06,
        tracheostomy: random() < 0.02,
        inotropeHours: between(random, 6, ventilationHours * 0.8, 1),
        maxVis24h: between(random, 2, 45, 1),
        lactate: {
          arrival: between(random, 0.8, 4.5, 1),
          at6h: between(random, 0.7, 4, 1),
          at24h: between(random, 0.6, 3.2, 1),
        },
        postopVasodilators: phClass === "None" ? false : random() < 0.6,
        chestDrain24h: between(random, 120, 1400),
        lcos,
        rvFailure,
        phCrisis,
        arrhythmias,
        aki,
        reExploration,
        strokeTia,
        infection: infectionTypes.length > 0 ? infectionTypes : ["None"],
        icuDischargeDate: isoDate(icuDischargeDate),
        consolidatedComplications: consolidated,
      },
      s8_discharge: {
        hospitalDischargeDate: isoDate(hospitalDischargeDate),
        dischargeStatus: diedInHospital ? "Died in hospital" : "Alive",
        hospitalDeathDate: hospitalDeathDate ? isoDate(hospitalDeathDate) : null,
        hospitalDeathCause: diedInHospital
          ? pickWeighted(random, [
              [["LCOS/RV failure"], 5],
              [["Sepsis"], 2],
              [["Bleeding"], 2],
              [["Multiorgan failure"], 2],
              [["Arrhythmia"], 1],
            ] as [string[], number][])
          : null,
        dischargePasp: diedInHospital ? null : Math.round(pasp * between(random, 0.5, 0.8)),
        dischargeLvef: diedInHospital ? null : lvef,
        dischargeTapse: diedInHospital ? null : between(random, 11, 24, 1),
        residualValveDysfunction: diedInHospital ? null : random() < 0.2,
        dischargeRhythm: diedInHospital ? null : random() < 0.3 ? "AF" : random() < 0.05 ? "Paced" : "Sinus",
        dischargeNyha: diedInHospital ? null : pick(random, ["I", "I", "II", "II", "III"]),
      },
      s9_followup: {
        vitalStatus30d: diedInHospital || followupDeceased ? "Deceased" : "Alive",
        deceasedDate: diedInHospital || followupDeceased ? isoDate(shiftDays(surgeryDate, between(random, 3, 30))) : null,
        placeOfDeath: diedInHospital || followupDeceased ? pick(random, ["Hospital", "Home", "Home"]) : null,
        causeOfDeath: diedInHospital || followupDeceased ? pick(random, ["Cardiogenic shock", "Refractory RV failure", "Sepsis", "Multiorgan failure"]) : null,
        nyha30d: diedInHospital || followupDeceased ? null : pick(random, ["I", "I", "II", "II", "III"]),
        readmission30d: readmission,
        readmissionDate: readmission ? isoDate(shiftDays(hospitalDischargeDate, between(random, 5, 28))) : null,
        readmissionCause: readmission ? subset(random, ["Infection", "Bleeding", "Arrhythmia", "Large pericardial effusion/temponade"], 1, 2) : null,
        reoperation: random() < 0.05,
        inrMonitoring,
        lastInr: inrMonitoring ? between(random, 1.6, 3.6, 1) : null,
        inrBarriers: !inrMonitoring && mechanicalValves.length > 0 ? subset(random, ["Cost", "Distance", "Lab availability"], 1, 2) : null,
        followupPasp: hasClinicVisit ? Math.round(pasp * between(random, 0.5, 0.85)) : null,
        followupTapse: hasClinicVisit ? between(random, 11, 24, 1) : null,
        followupLvef: hasClinicVisit ? lvef : null,
        prosthesisFunction: mechanicalValves.length > 0 && random() < 0.8 ? "Normal prosthesis function, no thrombus" : null,
      },
    };
    records.push({ clientId, mrn, data });
  }
  return records;
}