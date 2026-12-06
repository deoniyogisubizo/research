// npm run verify:export - builds a workbook from generated demo records and
// checks that every one of the 156 questions is present in the Data sheet
// (variable key row) and in the Codebook sheet.

import "./env";
import { writeFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { generateDemoPatients } from "./demo-data";
import { createPatient } from "../lib/server/patients";
import { connectDB, getDbName } from "../lib/db";
import Patient from "../models/Patient";
import User from "../models/User";
import { toPatientView } from "../lib/server/patients";
import { workbookToStream, EXPORT_COLUMNS, type ExportMeta } from "../lib/export";
import { allQuestionNumbers } from "../config/fields";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { randomUUID } from "node:crypto";

async function main() {
  await connectDB();
  let actorUser = await User.findOne({ role: "admin" }).sort({ createdAt: 1 });
  if (!actorUser) {
    const user = new User({ username: "verify-export", fullName: "Export Verify", role: "admin" });
    await user.setPassword(randomUUID());
    await user.save();
    actorUser = user;
  }
  const actor = { userId: String(actorUser._id), username: actorUser.username, role: "admin" as const };

  // Use existing demo records when present, otherwise create a handful.
  let docs = await Patient.find({ isDemo: true }).limit(50).sort({ createdAt: 1 });
  if (docs.length === 0) {
    console.log("No demo records found; generating a temporary set for the workbook check.");
    const records = generateDemoPatients(12);
    for (const record of records) {
      await createPatient({ clientId: record.clientId, mrn: record.mrn, data: record.data, isDemo: true }, actor);
    }
    docs = await Patient.find({ isDemo: true }).limit(50).sort({ createdAt: 1 });
  }
  const patients = docs.map(toPatientView);
  const meta: ExportMeta = {
    title: "Preoperative Pulmonary Hypertension and Early Outcomes After RHD Surgery in Rwanda",
    exportedBy: actor.username,
    exportedAt: new Date(),
    filters: { "surgery from": "any", "surgery to": "any", "PH severity": "all" },
    deidentified: false,
    recordCount: patients.length,
    completeCount: patients.filter((patient) => patient.status === "complete").length,
    incompleteCount: patients.filter((patient) => patient.status !== "complete").length,
  };

  const stream = await workbookToStream(patients, meta);
  const target = "/tmp/rhd-export-check.xlsx";
  await pipeline(stream, createWriteStream(target));
  console.log(`Workbook written to ${target} (${patients.length} records).`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(target);
  const data = workbook.getWorksheet("Data");
  const codebook = workbook.getWorksheet("Codebook");
  if (!data || !codebook) throw new Error("Data or Codebook sheet missing");

  const keys = new Set<string>();
  data.eachRow((row, rowNumber) => {
    if (rowNumber === 2) {
      row.eachCell((cell) => {
        if (cell.value !== null && cell.value !== undefined) keys.add(String(cell.value));
      });
    }
  });
  const missingKeys = EXPORT_COLUMNS.filter((column) => !keys.has(column.key)).map((column) => column.key);
  console.log(`Data sheet columns: ${keys.size} (registry variables: ${EXPORT_COLUMNS.length})`);
  console.log(`Data sheet row 2 key sample: ${data.getCell(2, 8).value}, row 3 label: ${data.getCell(3, 8).value}`);

  const codebookQuestions = new Set<number>();
  codebook.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const question = row.getCell(2).value;
    if (typeof question === "number") codebookQuestions.add(question);
  });
  const missingQuestions = allQuestionNumbers().filter((question) => !codebookQuestions.has(question));
  console.log(`Codebook question numbers: ${codebookQuestions.size} (expected 156)`);

  const summary = workbook.getWorksheet("Summary");
  const completion = workbook.getWorksheet("Completion");
  console.log(`Sheets present: ${workbook.worksheets.map((sheet) => sheet.name).join(", ")}`);
  console.log(`Summary A1: ${summary?.getCell("A1").value}`);
  console.log(`Completion header: ${completion?.getCell(1, 1).value} / ${completion?.getCell(1, 4).value}`);

  const ok = missingKeys.length === 0 && missingQuestions.length === 0;
  console.log(ok ? "EXPORT CHECK PASSED" : `EXPORT CHECK FAILED: ${missingKeys.length} keys, ${missingQuestions.length} questions missing`);
  if (!ok) {
    console.log("missing keys:", missingKeys.slice(0, 20));
    console.log("missing questions:", missingQuestions.slice(0, 20));
  }
  console.log(`Verified on ${getDbName()}.`);
  process.exit(ok ? 0 : 1);
}

main().catch((error) => {
  console.error("verify:export failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});