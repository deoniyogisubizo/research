import { describe, expect, it } from "vitest";
import {
  computeBmi,
  classifyHb,
  classifyHct,
  classifyPlatelets,
  classifyCreatinine,
  classifyUrea,
  classifyEgfr,
  classifyAlbumin,
  classifyLvedd,
  classifyLvesd,
  classifyLvef,
  classifyLaSize,
  classifyTrv,
  classifyPhSeverity,
  computeTrGradient,
  computePasp,
  classifyCpbMinutes,
  classifyCrossClampMinutes,
  computeVis,
  classifyVis,
  autoRap,
  daysBetween,
  prolongedVentilation,
  prolongedIcuStay,
  prolongedLos,
  suggestValvesOperated,
} from "@/lib/calc";

describe("BMI", () => {
  it("computes BMI from weight and height", () => {
    expect(computeBmi(70, 175)).toBe(22.9);
  });
  it("returns null when a value is missing", () => {
    expect(computeBmi(null, 175)).toBeNull();
    expect(computeBmi(70, 0)).toBeNull();
  });
});

describe("laboratory categories", () => {
  it("classifies Hb by sex", () => {
    expect(classifyHb(13.2, "Male")).toBe("normal");
    expect(classifyHb(12.5, "Male")).toBe("mild");
    expect(classifyHb(12.5, "Female")).toBe("normal");
    expect(classifyHb(9.4, "Female")).toBe("moderate");
    expect(classifyHb(7.4, "Male")).toBe("severe");
  });

  it("classifies hematocrit with critical thresholds first", () => {
    expect(classifyHct(61, "Male")).toBe("critical");
    expect(classifyHct(58, "Male")).toBe("high");
    expect(classifyHct(45, "Male")).toBe("normal");
    expect(classifyHct(38, "Male")).toBe("low");
    expect(classifyHct(40, "Female")).toBe("normal");
    expect(classifyHct(20, "Female")).toBe("critical");
  });

  it("classifies platelets", () => {
    expect(classifyPlatelets(200)).toBe("normal");
    expect(classifyPlatelets(120)).toBe("thrombocytopenia");
    expect(classifyPlatelets(500)).toBe("thrombocytosis");
  });

  it("classifies creatinine, urea, eGFR and albumin", () => {
    expect(classifyCreatinine(90)).toBe("normal");
    expect(classifyCreatinine(140)).toBe("mildly_elevated");
    expect(classifyCreatinine(300)).toBe("moderately_elevated");
    expect(classifyCreatinine(500)).toBe("severely_elevated");
    expect(classifyUrea(2)).toBe("low");
    expect(classifyUrea(5)).toBe("normal");
    expect(classifyUrea(10)).toBe("mildly_elevated");
    expect(classifyUrea(20)).toBe("markedly_elevated");
    expect(classifyUrea(40)).toBe("critical");
    expect(classifyEgfr(95)).toBe("normal_or_high");
    expect(classifyEgfr(70)).toBe("mildly_decreased");
    expect(classifyEgfr(50)).toBe("mildly_to_moderately_decreased");
    expect(classifyEgfr(40)).toBe("moderately_to_severely_decreased");
    expect(classifyEgfr(20)).toBe("severely_decreased");
    expect(classifyEgfr(10)).toBe("kidney_failure");
    expect(classifyAlbumin(22)).toBe("marked_hypo");
    expect(classifyAlbumin(30)).toBe("mild_hypo");
    expect(classifyAlbumin(45)).toBe("normal");
  });
});

describe("echocardiography categories", () => {
  it("classifies LVEDD by sex", () => {
    expect(classifyLvedd(50, "Male")).toBe("normal");
    expect(classifyLvedd(60, "Male")).toBe("mildly_dilated");
    expect(classifyLvedd(66, "Male")).toBe("moderately_dilated");
    expect(classifyLvedd(70, "Male")).toBe("severely_dilated");
    expect(classifyLvedd(59, "Female")).toBe("moderately_dilated");
    expect(classifyLvedd(54, "Female")).toBe("mildly_dilated");
  });

  it("classifies LVESD and LVEF", () => {
    expect(classifyLvesd(38)).toBe("normal");
    expect(classifyLvesd(50)).toBe("mildly_enlarged");
    expect(classifyLvesd(60)).toBe("moderately_enlarged");
    expect(classifyLvesd(70)).toBe("severely_enlarged");
    expect(classifyLvef(60)).toBe("normal");
    expect(classifyLvef(50)).toBe("mildly_reduced");
    expect(classifyLvef(40)).toBe("moderately_reduced");
    expect(classifyLvef(25)).toBe("severely_reduced");
  });

  it("classifies LA size by sex", () => {
    expect(classifyLaSize(38, "Male")).toBe("normal");
    expect(classifyLaSize(43, "Male")).toBe("mildly_enlarged");
    expect(classifyLaSize(49, "Male")).toBe("moderately_enlarged");
    expect(classifyLaSize(55, "Male")).toBe("severely_enlarged");
    expect(classifyLaSize(41, "Female")).toBe("mildly_enlarged");
    expect(classifyLaSize(50, "Female")).toBe("severely_enlarged");
  });

  it("classifies TRV by bands", () => {
    expect(classifyTrv(2.5)).toBe("normal");
    expect(classifyTrv(2.9)).toBe("mild");
    expect(classifyTrv(3.4)).toBe("moderate");
    expect(classifyTrv(3.8)).toBe("severe");
  });
});

describe("pulmonary pressure calculations", () => {
  it("derives the TR gradient as 4 x TRV^2", () => {
    expect(computeTrGradient(2.8)).toBe(31);
  });

  it("derives PASP as TR gradient + RAP", () => {
    expect(computePasp(31, 8)).toBe(39);
  });

  it("classifies PH severity from PASP", () => {
    expect(classifyPhSeverity(35)).toBe("None");
    expect(classifyPhSeverity(36)).toBe("Mild");
    expect(classifyPhSeverity(49)).toBe("Mild");
    expect(classifyPhSeverity(50)).toBe("Moderate");
    expect(classifyPhSeverity(59)).toBe("Moderate");
    expect(classifyPhSeverity(60)).toBe("Severe");
    expect(classifyPhSeverity(120)).toBe("Severe");
  });

  it("auto-selects RAP from IVC diameter and collapse", () => {
    expect(autoRap(18, 60)).toBe(3);
    expect(autoRap(18, 40)).toBe(8);
    expect(autoRap(25, 60)).toBe(8);
    expect(autoRap(25, 40)).toBe(15);
    expect(autoRap(18, null)).toBeNull();
  });
});

describe("intra-operative categories", () => {
  it("classifies CPB and cross-clamp time", () => {
    expect(classifyCpbMinutes(45)).toBe("Short/Low-Risk (<60 minutes)");
    expect(classifyCpbMinutes(90)).toBe("Moderate Duration (60 to 120)");
    expect(classifyCpbMinutes(150)).toBe("Extended/Intermediate (120 to 180)");
    expect(classifyCpbMinutes(200)).toBe("Prolonged (>180)");
    expect(classifyCrossClampMinutes(50)).toBe("Short/Low Risk <=60 minutes");
    expect(classifyCrossClampMinutes(70)).toBe("Intermediate Risk 60-90");
    expect(classifyCrossClampMinutes(100)).toBe("Prolonged/High Risk >90");
  });

  it("computes the VIS and its category", () => {
    // dopamine 5 + dobutamine 5 + 10 x milrinone 0.5 + 100 x epi 0.05
    const vis = computeVis({ dopamine: 5, dobutamine: 5, milrinone: 0.5, epinephrine: 0.05 });
    expect(vis).toBe(5 + 5 + 5 + 5);
    expect(classifyVis(5)).toBe("Low");
    expect(classifyVis(15)).toBe("Moderate");
    expect(classifyVis(25)).toBe("High");
    expect(computeVis({})).toBeNull();
  });

  it("suggests the number of valves from procedures", () => {
    expect(suggestValvesOperated(["MV replacement"])).toBe(1);
    expect(suggestValvesOperated(["MV replacement", "AV replacement"])).toBe(2);
    expect(suggestValvesOperated(["MV repair", "AV repair", "TV repair (De Vega, Ring, Other)"])).toBe(3);
    expect(suggestValvesOperated(["CABG"])).toBeNull();
  });
});

describe("length of stay and derived booleans", () => {
  it("computes whole days between dates", () => {
    expect(daysBetween("2026-01-01T08:00:00Z", "2026-01-05T20:00:00Z")).toBe(4);
    expect(daysBetween("2026-01-05", "2026-01-01")).toBeNull();
    expect(daysBetween(null, "2026-01-01")).toBeNull();
  });

  it("derives prolonged ventilation, ICU stay and LOS", () => {
    expect(prolongedVentilation(24)).toBe(false);
    expect(prolongedVentilation(24.5)).toBe(true);
    expect(prolongedIcuStay(3)).toBe(false);
    expect(prolongedIcuStay(4)).toBe(true);
    expect(prolongedLos(14)).toBe(false);
    expect(prolongedLos(15)).toBe(true);
  });
});