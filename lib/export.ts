// Excel (.xlsx) and CSV export generated from the field registry so every one
// of the 156 questions appears in the Data and Codebook sheets. The workbook is
// streamed to the client through a Node stream so large exports do not time out.

import ExcelJS from "exceljs";
import { Readable, PassThrough } from "node:stream";
import { SECTIONS } from "@/config/fields";
import type { FieldDef, SectionId } from "@/config/types";
import { formatDay } from "./dates";
import {
  FOLLOWUP_WINDOW_DAYS,
  followupAnchor,
  followupDailyEntries,
  followupDayKey,
  followupEntryHasData,
} from "./s9-followup";
import type { PatientView } from "./server/patients";

export interface ColumnDef {
  key: string;
  label: string;
  sectionId: SectionId;
  field: FieldDef | null;
  kind: "value" | "boolean" | "multi" | "number" | "date" | "text";
  numberFormat: "0" | "0.0" | "0.00";
}

import { ReportFilters } from "@/lib/server/report-filter";

export interface ExportMeta {
  title: string;
  exportedBy: string;
  exportedAt: Date;
  filters: Record<string, string>;
  deidentified: boolean;
  recordCount: number;
  completeCount: number;
  incompleteCount: number;
}

const SECTION_SHADES = ["FF475569", "FF64748B", "FF334155", "FF7A8CA3", "FF475569", "FF64748B", "FF334155", "FF7A8CA3", "FF475569", "FF64748B"];

function numberFormatFor(field: FieldDef): ColumnDef["numberFormat"] {
  if (field.step === undefined) return "0";
  if (field.step === 0.01) return "0.00";
  if (field.step <= 0.1) return "0.0";
  return "0";
}

/** One column per variable; multi-selects expand to one 0/1 column per option. */
export function buildColumns(): ColumnDef[] {
  const columns: ColumnDef[] = [];
  for (const section of SECTIONS) {
    for (const field of section.fields) {
      const base = {
        sectionId: section.id,
        field,
        numberFormat: numberFormatFor(field),
      };
      if (field.kind === "group" && field.subFields) {
        const items = field.array ? (field.maxItems ?? 3) : 1;
        for (let i = 1; i <= items; i += 1) {
          for (const sub of field.subFields) {
            const subLabel =
              sub.label === field.label
                ? `${field.label} (${sub.key})`
                : sub.label;
            columns.push({
              ...base,
              key: field.array ? `${field.key}.${i}.${sub.key}` : `${field.key}.${sub.key}`,
              label: field.array ? `${field.label} ${i}: ${subLabel}` : `${field.label}: ${subLabel}`,
              kind: sub.kind === "number" ? "number" : "text",
              numberFormat: numberFormatFor(sub),
            });
          }
        }
        continue;
      }
      if (field.kind === "checkbox" && field.options) {
        for (const option of field.options) {
          columns.push({
            ...base,
            key: `${field.key}__${option.value}`,
            label: `${field.label}: ${option.label}`,
            kind: "multi",
            numberFormat: "0",
          });
        }
        if (field.other) {
          columns.push({ ...base, key: `${field.key}Other`, label: `${field.label} (other text)`, kind: "text", numberFormat: "0" });
        }
        continue;
      }
      columns.push({
        ...base,
        key: field.key,
        label: field.unit ? `${field.label} (${field.unit})` : field.label,
        kind:
          field.kind === "number"
            ? "number"
            : field.kind === "date"
              ? "date"
              : field.kind === "boolean"
                ? "boolean"
                : "text",
      });
    }
  }
  return columns;
}

export const EXPORT_COLUMNS = buildColumns();

export function columnIndexToLetter(index: number): string {
  let letter = "";
  let n = index;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

export function sectionDataKeyOf(sectionId: SectionId): string {
  return SECTIONS.find((s) => s.id === sectionId)?.dataKey ?? "";
}

export function sectionTitleFor(sectionId: SectionId): string {
  const section = SECTIONS.find((s) => s.id === sectionId);
  if (!section) return sectionId;
  return section.num ? `S${section.num}. ${section.title}` : section.title;
}

interface CellResult {
  value: any;
  kind: ColumnDef["kind"];
}

function cellValue(column: ColumnDef, patient: PatientView): CellResult {
  const sectionData = patient.data?.[sectionDataKeyOf(column.sectionId)] ?? {};
  if (column.key.includes(".")) {
    const parts = column.key.split(".");
    if (parts.length === 3) {
      const list = sectionData[parts[0]];
      const item = Array.isArray(list) ? list[Number(parts[1]) - 1] : undefined;
      return { value: item?.[parts[2]] ?? null, kind: column.kind };
    }
    return { value: sectionData[parts[0]]?.[parts[1]] ?? null, kind: column.kind };
  }
  const raw = sectionData[column.field?.key ?? column.key];
  if (raw === null || raw === undefined || raw === "") return { value: null, kind: column.kind };
  if (column.kind === "multi") {
    const values = Array.isArray(raw) ? raw : [];
    const optionValue = column.key.slice(column.key.indexOf("__") + 2);
    return { value: values.includes(optionValue) ? 1 : 0, kind: "number" };
  }
  if (column.kind === "boolean") {
    return { value: raw ? 1 : 0, kind: "number" };
  }
  return { value: raw, kind: column.kind };
}

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(patients: PatientView[], meta: ExportMeta): string {
  const columns = EXPORT_COLUMNS;
  const lines: string[] = [];
  lines.push(csvEscape(meta.title));
  lines.push(
    `Exported ${meta.exportedAt.toISOString()} by ${csvEscape(meta.exportedBy)}${meta.deidentified ? " (de-identified)" : ""}`,
  );
  lines.push(columns.map((c) => sectionTitleFor(c.sectionId)).join(","));
  lines.push(columns.map((c) => csvEscape(c.key)).join(","));
  lines.push(columns.map((c) => csvEscape(c.label)).join(","));
  for (const patient of patients) {
    const values = columns.map((column) => {
      const { value, kind } = cellValue(column, patient);
      if (kind === "date" && value) return csvEscape(formatDay(new Date(value)));
      return csvEscape(value);
    });
    lines.push(values.join(","));
  }
  return lines.join("\n");
}

function thinBorder(): Partial<ExcelJS.Borders> {
  const side: ExcelJS.Border = { style: "thin", color: { argb: "FFCBD5E1" } };
  return { top: side, bottom: side, left: side, right: side };
}

function identificationHeaders(deidentified: boolean): string[] {
  return deidentified
    ? ["Study ID", "Client ID", "Status", "Schema version", "Created", "Updated"]
    : ["Study ID", "MRN", "Names", "Telephone", "Status", "Created", "Updated"];
}

function styleHeaderRows(sheet: ExcelJS.Worksheet, columns: ColumnDef[], dataStartColumn: number, deidentified: boolean) {
  const sectionFill: Record<string, string> = {};
  SECTIONS.forEach((section, index) => {
    sectionFill[section.id] = SECTION_SHADES[index % SECTION_SHADES.length];
  });

  // Identification block (columns before the questionnaire)
  const idColumns = identificationHeaders(deidentified);
  idColumns.forEach((label, index) => {
    for (const row of [1, 2, 3]) {
      const cell = sheet.getCell(row, index + 1);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: row === 2,
        color: { argb: "FFE2E8F0" },
      };
      cell.border = thinBorder();
      cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    }
    sheet.getCell(2, index + 1).value = label;
  });
  if (idColumns.length > 1) sheet.mergeCells(1, 1, 1, idColumns.length);
  sheet.getCell(1, 1).value = "Record";

  // Section bands (row 1), keys (row 2), labels (row 3)
  let bandStart = 0;
  let currentSection = columns[0]?.sectionId;
  const finishBand = (endIndexExclusive: number) => {
    const sectionId = columns[bandStart]?.sectionId;
    if (!sectionId) return;
    const startCol = bandStart + dataStartColumn;
    const endCol = endIndexExclusive + dataStartColumn - 1;
    for (let col = startCol; col <= endCol; col += 1) {
      const cell = sheet.getCell(1, col);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sectionFill[sectionId] } };
      cell.border = thinBorder();
    }
    if (endCol > startCol) sheet.mergeCells(1, startCol, 1, endCol);
    sheet.getCell(1, startCol).value = sectionTitleFor(sectionId);
  };
  columns.forEach((column, index) => {
    if (column.sectionId !== currentSection) {
      finishBand(index);
      bandStart = index;
      currentSection = column.sectionId;
    }
    const keyCell = sheet.getCell(2, index + dataStartColumn);
    keyCell.value = column.key;
    keyCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    keyCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    keyCell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    keyCell.border = thinBorder();

    const labelCell = sheet.getCell(3, index + dataStartColumn);
    labelCell.value = column.label;
    labelCell.font = { name: "Calibri", size: 10, color: { argb: "FFE2E8F0" } };
    labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    labelCell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    labelCell.border = thinBorder();
  });
  finishBand(columns.length);
}

export function identificationValues(patient: PatientView, deidentified: boolean): (string | null)[] {
  return deidentified
    ? [
        patient.studyId ?? "",
        patient.clientId,
        patient.status,
        String(patient.schemaVersion),
        patient.createdAt,
        patient.updatedAt,
      ]
    : [
        patient.studyId ?? "",
        patient.mrn,
        patient.names,
        patient.phone,
        patient.status,
        patient.createdAt,
        patient.updatedAt,
      ];
}

export async function workbookToStream(
  patients: PatientView[],
  meta: ExportMeta,
): Promise<Readable> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RHD Surgery Data Entry";
  workbook.created = meta.exportedAt;

  const summary = workbook.addWorksheet("Summary");
  const data = workbook.addWorksheet("Data");
  const codebook = workbook.addWorksheet("Codebook");
  const completion = workbook.addWorksheet("Completion");

  const columns = EXPORT_COLUMNS;
  const dataStartColumn = identificationHeaders(meta.deidentified).length + 1;
  styleHeaderRows(data, columns, dataStartColumn, meta.deidentified);

  patients.forEach((patient, index) => {
    const rowNumber = index + 4;
    const idValues = identificationValues(patient, meta.deidentified);
    idValues.forEach((value, colIndex) => {
      const cell = data.getCell(rowNumber, colIndex + 1);
      cell.border = thinBorder();
      cell.font = { name: "Calibri", size: 10 };
      if (value !== null && value !== undefined && value !== "") cell.value = value;
      if (rowNumber % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    });
    columns.forEach((column, colIndex) => {
      const { value, kind } = cellValue(column, patient);
      const cell = data.getCell(rowNumber, colIndex + dataStartColumn);
      cell.border = thinBorder();
      cell.font = { name: "Calibri", size: 10 };
      if (value !== null && value !== undefined && value !== "") {
        if (kind === "date") {
          cell.value = new Date(value);
          cell.numFmt = "dd-mmm-yyyy";
        } else if (kind === "number") {
          cell.value = Number(value);
          cell.numFmt = column.numberFormat;
          cell.alignment = { horizontal: "right" };
        } else {
          cell.value = String(value);
        }
      }
      if (rowNumber % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    });
  });

  writeSummarySheet(summary, meta, columns, dataStartColumn);
  writeCodebookSheet(codebook, columns, dataStartColumn);
  writeCompletionSheet(completion, patients, meta);
  writeDailyFollowupSheet(workbook.addWorksheet("S9 Daily"), patients, meta);

  data.views = [{ state: "frozen", xSplit: dataStartColumn - 1, ySplit: 3 }];
  data.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 3, column: columns.length + dataStartColumn - 1 },
  };
  columns.forEach((column, index) => {
    data.getColumn(index + dataStartColumn).width = Math.min(38, Math.max(10, Math.round(column.label.length * 0.9) + 6));
  });
  idWidths(data, identificationHeaders(meta.deidentified));

  // Everything is built; stream the finished workbook straight to the client so
  // large exports do not have to be buffered first.
  const stream = new PassThrough();
  workbook.xlsx.write(stream as any).catch(() => {
    stream.destroy(new Error("Workbook write failed"));
  });
  return stream;
}

function idWidths(sheet: ExcelJS.Worksheet, idColumns: string[]) {
  idColumns.forEach((label, index) => {
    sheet.getColumn(index + 1).width = label === "Names" ? 24 : 14;
  });
}

function writeSummarySheet(
  sheet: ExcelJS.Worksheet,
  meta: ExportMeta,
  columns: ColumnDef[],
  dataStartColumn: number,
) {
  const letter = (key: string) => {
    const index = columns.findIndex((c) => c.key === key);
    return index >= 0 ? columnIndexToLetter(index + dataStartColumn) : null;
  };
  const lastRow = 3 + Math.max(meta.recordCount, 1);
  const phCol = letter("phSeverity");
  const dischargeCol = letter("dischargeStatus");
  const lcosCol = letter("lcos");
  const rvCol = letter("rvFailure");
  const akiCol = letter("aki");
  const ventCol = letter("prolongedVentilation");
  const icuCol = letter("icuLosDays");
  const losCol = letter("hospitalLosDays");
  const vitalCol = letter("vitalStatus30d");
  const range = (col: string | null) => (col ? `Data!$${col}$4:$${col}$${lastRow}` : "");

  const cell = (row: number, col: number, value: any, bold = false, size = 10) => {
    const target = sheet.getCell(row, col);
    target.value = value;
    target.font = { name: "Calibri", size, bold };
    return target;
  };

  cell(1, 1, meta.title, true, 14);
  cell(2, 1, `Exported: ${meta.exportedAt.toISOString()} by ${meta.exportedBy}${meta.deidentified ? " (de-identified)" : ""}`);
  cell(3, 1, `Filters: ${Object.entries(meta.filters).map(([k, v]) => `${k}=${v}`).join(", ") || "none"}`);
  cell(4, 1, `Records: ${meta.recordCount} (complete ${meta.completeCount}, incomplete ${meta.incompleteCount})`);

  cell(6, 1, "Key outcomes by pulmonary hypertension severity", true, 12);
  const headers = [
    "PH severity",
    "Records",
    "In-hospital mortality",
    "30-day mortality",
    "LCOS",
    "RV failure",
    "AKI",
    "Prolonged ventilation",
    "Mean ICU stay (days)",
    "Mean hospital stay (days)",
  ];
  headers.forEach((header, index) => {
    const target = cell(7, index + 1, header, true);
    target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    target.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    target.border = thinBorder();
    target.alignment = { wrapText: true, vertical: "middle" };
  });

  const phClasses = ["None", "Mild", "Moderate", "Severe"];
  const countsIf = (extra: string | null) => {
    const criteria = [range(phCol), `"${extra}"`].filter(Boolean).join(",");
    return `COUNTIFS(${criteria}`;
  };

  phClasses.forEach((ph, index) => {
    const row = 8 + index;
    const fill = index % 2 === 0 ? "FFF8FAFC" : "FFF1F5F9";
    for (let col = 1; col <= 10; col += 1) {
      sheet.getCell(row, col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
      sheet.getCell(row, col).border = thinBorder();
      sheet.getCell(row, col).font = { name: "Calibri", size: 10 };
    }
    cell(row, 1, ph);
    const base = `COUNTIFS(${range(phCol)},"${ph}")`;
    cell(row, 2, `=${base}`).numFmt = "0";
    cell(row, 3, dischargeCol ? `=IFERROR(COUNTIFS(${range(phCol)},"${ph}",${range(dischargeCol)},"Died in hospital")/${base},"")` : "").numFmt = "0.0%";
    cell(row, 4, vitalCol ? `=IFERROR(COUNTIFS(${range(phCol)},"${ph}",${range(vitalCol)},"Deceased")/${base},"")` : "").numFmt = "0.0%";
    cell(row, 5, lcosCol ? `=COUNTIFS(${range(phCol)},"${ph}",${range(lcosCol)},1)` : "");
    cell(row, 6, rvCol ? `=COUNTIFS(${range(phCol)},"${ph}",${range(rvCol)},1)` : "");
    cell(row, 7, akiCol ? `=COUNTIFS(${range(phCol)},"${ph}",${range(akiCol)},1)` : "");
    cell(row, 8, ventCol ? `=COUNTIFS(${range(phCol)},"${ph}",${range(ventCol)},1)` : "");
    cell(row, 9, icuCol ? `=IFERROR(AVERAGEIFS(${range(icuCol)},${range(phCol)},"${ph}"),"")` : "").numFmt = "0.0";
    cell(row, 10, losCol ? `=IFERROR(AVERAGEIFS(${range(losCol)},${range(phCol)},"${ph}"),"")` : "").numFmt = "0.0";
  });

  const allRow = 8 + phClasses.length;
  for (let col = 1; col <= 10; col += 1) {
    sheet.getCell(allRow, col).border = thinBorder();
    sheet.getCell(allRow, col).font = { name: "Calibri", size: 10, bold: true };
  }
  cell(allRow, 1, "All", true);
  const total = `COUNTA(${range(phCol)})`;
  cell(allRow, 2, `=COUNTIF(${range(phCol)},"<>")`).numFmt = "0";
  cell(allRow, 3, dischargeCol ? `=IFERROR(COUNTIFS(${range(dischargeCol)},"Died in hospital")/${total},"")` : "").numFmt = "0.0%";
  cell(allRow, 4, vitalCol ? `=IFERROR(COUNTIFS(${range(vitalCol)},"Deceased")/${total},"")` : "").numFmt = "0.0%";
  cell(allRow, 5, lcosCol ? `=COUNTIFS(${range(lcosCol)},1)` : "");
  cell(allRow, 6, rvCol ? `=COUNTIFS(${range(rvCol)},1)` : "");
  cell(allRow, 7, akiCol ? `=COUNTIFS(${range(akiCol)},1)` : "");
  cell(allRow, 8, ventCol ? `=COUNTIFS(${range(ventCol)},1)` : "");
  cell(allRow, 9, icuCol ? `=IFERROR(AVERAGE(${range(icuCol)}),"")` : "").numFmt = "0.0";
  cell(allRow, 10, losCol ? `=IFERROR(AVERAGE(${range(losCol)}),"")` : "").numFmt = "0.0";

  sheet.getColumn(1).width = 24;
  for (let col = 2; col <= 10; col += 1) sheet.getColumn(col).width = 18;
}

function writeCodebookSheet(sheet: ExcelJS.Worksheet, columns: ColumnDef[], dataStartColumn: number) {
  const headers = [
    "Variable key",
    "Question no.",
    "Label",
    "Section",
    "Type",
    "Allowed options / codes",
    "Unit",
    "Conditional rule",
    "Excel column",
  ];
  headers.forEach((header, index) => {
    const target = sheet.getCell(1, index + 1);
    target.value = header;
    target.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    target.border = thinBorder();
  });
  let row = 2;
  columns.forEach((column, index) => {
    const field = column.field;
    if (!field) return;
    const values: (string | number)[] = [
      column.key,
      field.q,
      column.label,
      sectionTitleFor(column.sectionId),
      field.kind,
      (field.options ?? []).map((o) => `${o.value}=${o.label}`).join("\n"),
      field.unit ?? "",
      field.conditional ? JSON.stringify(field.conditional) : "",
      columnIndexToLetter(index + dataStartColumn),
    ];
    values.forEach((value, colIndex) => {
      const target = sheet.getCell(row, colIndex + 1);
      target.value = value as any;
      target.font = { name: "Calibri", size: 10 };
      target.border = thinBorder();
      target.alignment = { wrapText: true, vertical: "top" };
      if (row % 2 === 1) target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    });
    row += 1;
  });
  [30, 12, 42, 28, 10, 50, 14, 30, 12].forEach((width, index) => sheet.getColumn(index + 1).width = width);
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

function writeCompletionSheet(sheet: ExcelJS.Worksheet, patients: PatientView[], meta: ExportMeta) {
  const headers = [
    meta.deidentified ? "Study ID" : "MRN",
    "Status",
    "Identification",
    "S1 Sociodemographic",
    "S2 RHD history",
    "S3 Comorbidities",
    "S4 Preop",
    "S5 Echo",
    "S6 Intraop",
    "S7 Postop",
    "S8 Discharge",
    "S9 Follow-up",
  ];
  headers.forEach((header, index) => {
    const target = sheet.getCell(1, index + 1);
    target.value = header;
    target.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    target.border = thinBorder();
    target.alignment = { wrapText: true };
  });
  patients.forEach((patient, index) => {
    const row = index + 2;
    const status = patient.sectionStatus ?? {};
    const values: string[] = [
      meta.deidentified ? (patient.studyId ?? "") : (patient.mrn ?? ""),
      patient.status,
      status.identification ?? "not_started",
      status.s1 ?? "not_started",
      status.s2 ?? "not_started",
      status.s3 ?? "not_started",
      status.s4 ?? "not_started",
      status.s5 ?? "not_started",
      status.s6 ?? "not_started",
      status.s7 ?? "not_started",
      status.s8 ?? "not_started",
      status.s9 ?? "not_started",
    ];
    values.forEach((value, colIndex) => {
      const target = sheet.getCell(row, colIndex + 1);
      target.value = value;
      target.font = { name: "Calibri", size: 10 };
      target.border = thinBorder();
      if (row % 2 === 1) target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    });
  });
  sheet.getColumn(1).width = 16;
  for (let col = 2; col <= headers.length; col += 1) sheet.getColumn(col).width = 16;
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

/**
 * One row per patient-day. The Data sheet keeps the latest 30-day snapshot;
 * this sheet preserves the full daily history entered in Section 9.
 */
function writeDailyFollowupSheet(
  sheet: ExcelJS.Worksheet,
  patients: PatientView[],
  meta: ExportMeta,
) {
  const dailyColumns = EXPORT_COLUMNS.filter((column) => column.sectionId === "s9");
  const headers = [
    meta.deidentified ? "Study ID" : "MRN",
    "Follow-up day",
    "Date",
    ...dailyColumns.map((column) => column.label),
  ];
  headers.forEach((header, index) => {
    const target = sheet.getCell(1, index + 1);
    target.value = header;
    target.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    target.border = thinBorder();
    target.alignment = { wrapText: true, vertical: "middle" };
  });

  let row = 2;
  for (const patient of patients) {
    const anchor = followupAnchor(patient.data);
    if (!anchor) continue;
    const entries = followupDailyEntries(patient.data);
    for (let day = 0; day <= FOLLOWUP_WINDOW_DAYS; day += 1) {
      const dateKey = followupDayKey(anchor, day);
      const entry = entries[dateKey];
      if (!entry || !followupEntryHasData(entry)) continue;
      const virtualPatient = {
        ...patient,
        data: { ...patient.data, s9_followup: entry },
      } as PatientView;

      const idValue = meta.deidentified ? (patient.studyId ?? "") : (patient.mrn ?? "");
      const values: any[] = [idValue, day, dateKey];
      values.forEach((value, index) => {
        const target = sheet.getCell(row, index + 1);
        target.value = value;
        target.font = { name: "Calibri", size: 10 };
        target.border = thinBorder();
        if (row % 2 === 1) {
          target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
      });

      dailyColumns.forEach((column, index) => {
        const { value, kind } = cellValue(column, virtualPatient);
        const target = sheet.getCell(row, index + 4);
        target.font = { name: "Calibri", size: 10 };
        target.border = thinBorder();
        if (value !== null && value !== undefined && value !== "") {
          if (kind === "date") {
            target.value = new Date(value);
            target.numFmt = "dd-mmm-yyyy";
          } else if (kind === "number") {
            target.value = Number(value);
            target.numFmt = column.numberFormat;
            target.alignment = { horizontal: "right" };
          } else {
            target.value = String(value);
          }
        }
        if (row % 2 === 1) {
          target.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        }
      });
      row += 1;
    }
  }

  sheet.getColumn(1).width = 16;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 14;
  dailyColumns.forEach((column, index) => {
    sheet.getColumn(index + 4).width = Math.min(
      38,
      Math.max(10, Math.round(column.label.length * 0.9) + 6),
    );
  });
  sheet.views = [{ state: "frozen", xSplit: 3, ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: 3 + dailyColumns.length },
  };
}

/**
 * Report-style export: a focused table with key columns for the reports page.
 * Columns: Patient name (or study ID), Date of surgery, Urgency, Discharge status (Alive/Deceased),
 * PH severity, Sex, Residence, plus the filter metadata in a summary sheet.
 */
interface ReportColumn {
  key: string;
  label: string;
  width: number;
  getValue: (patient: PatientView) => any;
}

const REPORT_COLUMNS: ReportColumn[] = [
  {
    key: "patientName",
    label: "Patient Name",
    width: 28,
    getValue: (p) => p.names ?? (p.studyId ?? "—"),
  },
  {
    key: "surgeryDate",
    label: "Date of Surgery",
    width: 18,
    getValue: (p) => p.data?.s6_intraop?.surgeryDate ? formatDay(new Date(p.data.s6_intraop.surgeryDate)) : "—",
  },
  {
    key: "urgency",
    label: "Urgency",
    width: 14,
    getValue: (p) => p.data?.s4_preop?.urgency ?? "—",
  },
  {
    key: "dischargeStatus",
    label: "Status",
    width: 14,
    getValue: (p) => p.data?.s8_discharge?.dischargeStatus ?? "—",
  },
  {
    key: "phSeverity",
    label: "PH Severity",
    width: 14,
    getValue: (p) => p.data?.s5_echo?.phSeverity ?? "—",
  },
  {
    key: "sex",
    label: "Sex",
    width: 10,
    getValue: (p) => p.data?.identification?.sex ?? "—",
  },
  {
    key: "residence",
    label: "Residence",
    width: 14,
    getValue: (p) => p.data?.s1_sociodemographic?.residence ?? "—",
  },
  {
    key: "completion",
    label: "Completion",
    width: 12,
    getValue: (p) => (p.status === "complete" ? "Complete" : "Incomplete"),
  },
  // --- Additional clinical fields ---
  {
    key: "nyhaPreop",
    label: "NYHA (preop)",
    width: 12,
    getValue: (p) => p.data?.s2_rhdHistory?.nyhaPreop ?? "—",
  },
  {
    key: "lvefPreop",
    label: "LVEF % (preop)",
    width: 14,
    getValue: (p) => p.data?.s5_echo?.lvefSimplex ?? p.data?.s5_echo?.lvefCategory ?? "—",
  },
  {
    key: "paspPreop",
    label: "PASP (preop)",
    width: 14,
    getValue: (p) => p.data?.s5_echo?.pasp ?? "—",
  },
  {
    key: "tapsePreop",
    label: "TAPSE (preop)",
    width: 14,
    getValue: (p) => p.data?.s5_echo?.tapse ?? "—",
  },
  {
    key: "cpbTime",
    label: "CPB (min)",
    width: 12,
    getValue: (p) => p.data?.s6_intraop?.cpbMinutes ?? "—",
  },
  {
    key: "crossClampTime",
    label: "Cross-clamp (min)",
    width: 14,
    getValue: (p) => p.data?.s6_intraop?.crossClampMinutes ?? "—",
  },
  {
    key: "procedures",
    label: "Procedure(s)",
    width: 24,
    getValue: (p) => Array.isArray(p.data?.s6_intraop?.procedures) ? p.data.s6_intraop.procedures.join(", ") : (p.data?.s6_intraop?.procedures ?? "—"),
  },
  {
    key: "icuLos",
    label: "ICU LOS (days)",
    width: 14,
    getValue: (p) => p.data?.s7_postop?.icuLosDays ?? "—",
  },
  {
    key: "hospitalLos",
    label: "Hospital LOS (days)",
    width: 16,
    getValue: (p) => p.data?.s8_discharge?.hospitalLosDays ?? "—",
  },
  {
    key: "nyhaDischarge",
    label: "NYHA (discharge)",
    width: 14,
    getValue: (p) => p.data?.s8_discharge?.dischargeNyha ?? "—",
  },
  {
    key: "vitalStatus30d",
    label: "30-day Status",
    width: 14,
    getValue: (p) => p.data?.s9_followup?.vitalStatus30d ?? "—",
  },
  {
    key: "readmission30d",
    label: "30-day Readmit",
    width: 14,
    getValue: (p) => p.data?.s9_followup?.readmission30d ? "Yes" : "No",
  },
  { key: "age", label: "Age", width: 8, getValue: (p) => p.data?.identification?.age ?? "—" },
  { key: "telephone", label: "Telephone", width: 14, getValue: (p) => p.data?.identification?.phone ?? "—" },
  { key: "residenceType", label: "Residence Type", width: 14, getValue: (p) => p.data?.s1_sociodemographic?.residenceType ?? "—" },
  { key: "insurance", label: "Health Insurance", width: 18, getValue: (p) => p.data?.s1_sociodemographic?.insurance ?? "—" },
  { key: "maritalStatus", label: "Marital Status", width: 16, getValue: (p) => p.data?.s1_sociodemographic?.maritalStatus ?? "—" },
  { key: "occupation", label: "Primary Occupation", width: 22, getValue: (p) => p.data?.s1_sociodemographic?.occupation ?? "—" },
  {
    key: "comorbidities",
    label: "Comorbidities",
    width: 22,
    getValue: (p) =>
      Array.isArray(p.data?.s3_comorbidities?.comorbidities)
        ? p.data.s3_comorbidities.comorbidities.join(", ")
        : (p.data?.s3_comorbidities?.comorbidities ?? "—"),
  },
  {
    key: "currentMedications",
    label: "Current Medications",
    width: 26,
    getValue: (p) =>
      Array.isArray(p.data?.s3_comorbidities?.currentMedications)
        ? p.data.s3_comorbidities.currentMedications.join(", ")
        : (p.data?.s3_comorbidities?.currentMedications ?? "—"),
  },
  { key: "smoking", label: "Smoking", width: 10, getValue: (p) => p.data?.s3_comorbidities?.smoking ?? "—" },
  { key: "rhdDuration", label: "RHD Duration (yrs)", width: 16, getValue: (p) => p.data?.s2_rhdHistory?.rhdDuration ?? "—" },
  { key: "ageAtDiagnosis", label: "Age at Diagnosis (yrs)", width: 16, getValue: (p) => p.data?.s2_rhdHistory?.ageAtDiagnosis ?? "—" },
  { key: "symptomOnset", label: "Symptom Onset", width: 16, getValue: (p) => p.data?.s2_rhdHistory?.symptomOnset ?? "—" },
  { key: "firstFacility", label: "First Facility", width: 20, getValue: (p) => p.data?.s2_rhdHistory?.firstFacility ?? "—" },
  { key: "timeToFirstVisit", label: "Time to First Visit (mos)", width: 22, getValue: (p) => p.data?.s2_rhdHistory?.timeToFirstVisit ?? "—" },
  { key: "acuteRheumaticFever", label: "Acute Rheumatic Fever", width: 22, getValue: (p) => p.data?.s2_rhdHistory?.acuteRheumaticFever ?? "—" },
  { key: "secondaryProphylaxis", label: "Secondary Prophylaxis", width: 24, getValue: (p) => p.data?.s2_rhdHistory?.secondaryProphylaxis ?? "—" },
  { key: "waitingListMonths", label: "Waiting List (mos)", width: 20, getValue: (p) => p.data?.s2_rhdHistory?.waitingListMonths ?? "—" },
  { key: "hfHospitalisations12m", label: "HF Hospitalisations (12m)", width: 24, getValue: (p) => p.data?.s2_rhdHistory?.hfHospitalisations12m ?? "—" },
  { key: "strokeHistory", label: "Stroke/TIA History", width: 22, getValue: (p) => p.data?.s2_rhdHistory?.strokeHistory ?? "—" },
  { key: "endocarditisHistory", label: "Endocarditis History", width: 24, getValue: (p) => p.data?.s2_rhdHistory?.endocarditisHistory ?? "—" },
  { key: "atrialFibrillation", label: "AF/Flutter History", width: 20, getValue: (p) => p.data?.s2_rhdHistory?.atrialFibrillation ?? "—" },
];

export function toCsvReport(patients: PatientView[], meta: ExportMeta, filters: ReportFilters): string {
  const lines: string[] = [];
  lines.push(`Report: ${meta.title}`);
  lines.push(`Exported: ${meta.exportedAt.toISOString()} by ${meta.exportedBy}${meta.deidentified ? " (de-identified)" : ""}`);
  lines.push(`Period: ${meta.filters.period || "All time"}`);
  lines.push(`Filters: ${Object.entries(meta.filters).map(([k, v]) => `${k}=${v}`).join(", ") || "none"}`);
  lines.push(`Records: ${meta.recordCount} (complete ${meta.completeCount}, incomplete ${meta.incompleteCount})`);
  lines.push("");

  const headers = REPORT_COLUMNS.map((c) => c.label);
  lines.push(headers.join(","));

  for (const patient of patients) {
    const values = REPORT_COLUMNS.map((col) => {
      const raw = col.getValue(patient);
      if (raw === null || raw === undefined) return "";
      return `"${String(raw).replace(/"/g, '""')}"`;
    });
    lines.push(values.join(","));
  }
  return lines.join("\n");
}

export async function workbookToStreamReport(
  patients: PatientView[],
  meta: ExportMeta,
  filters: ReportFilters,
): Promise<Readable> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RHD Surgery Data Entry";
  workbook.created = meta.exportedAt;

  const report = workbook.addWorksheet("Report");
  const summary = workbook.addWorksheet("Summary");

  // Report sheet
  // Headers
  REPORT_COLUMNS.forEach((col, index) => {
    const cell = report.getCell(1, index + 1);
    cell.value = col.label;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    report.getColumn(index + 1).width = col.width;
  });

  // Data rows
  patients.forEach((patient, rowIndex) => {
    const row = rowIndex + 2;
    REPORT_COLUMNS.forEach((col, colIndex) => {
      const cell = report.getCell(row, colIndex + 1);
      const value = col.getValue(patient);
      if (value !== null && value !== undefined && value !== "") {
        cell.value = value;
      }
      cell.font = { name: "Calibri", size: 10 };
      cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
      if (row % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    });
  });

  // Auto-filter
  report.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: REPORT_COLUMNS.length },
  };

  // Summary sheet with filter metadata
  const summaryHeaders = ["Field", "Value"];
  summaryHeaders.forEach((header, index) => {
    const cell = summary.getCell(1, index + 1);
    cell.value = header;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFE2E8F0" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
  });

  const summaryData = [
    ["Report title", meta.title],
    ["Exported", meta.exportedAt.toISOString()],
    ["Exported by", meta.exportedBy],
    ["De-identified", meta.deidentified ? "Yes" : "No"],
    ["Period", meta.filters.period || "All time"],
    ["PH severity", meta.filters["PH severity"] || "all"],
    ["Sex", meta.filters.sex || "all"],
    ["Discharge status", meta.filters["discharge status"] || "all"],
    ["Residence", meta.filters.residence || "all"],
    ["Completion", meta.filters.completion || "all"],
    ["", ""],
    ["Record count", meta.recordCount],
    ["Complete", meta.completeCount],
    ["Incomplete", meta.incompleteCount],
  ];

  summaryData.forEach(([field, value], index) => {
    const row = index + 2;
    const fieldCell = summary.getCell(row, 1);
    fieldCell.value = field;
    fieldCell.font = { name: "Calibri", size: 10, bold: true };
    fieldCell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
    const valueCell = summary.getCell(row, 2);
    valueCell.value = value;
    valueCell.font = { name: "Calibri", size: 10 };
    valueCell.border = { top: { style: "thin" }, bottom: { style: "thin" }, left: { style: "thin" }, right: { style: "thin" } };
  });

  summary.getColumn(1).width = 30;
  summary.getColumn(2).width = 40;

  // Freeze header row on report sheet
  report.views = [{ state: "frozen", ySplit: 1 }];

  const stream = new PassThrough();
  workbook.xlsx.write(stream as any).catch(() => {
    stream.destroy(new Error("Workbook write failed"));
  });
  return stream;
}