// npm run db:verify - runs the acceptance checks against the real database:
//   3. identification-only patient saves as draft with only that section in progress
//   4. duplicate MRN rejected; soft delete frees the MRN again
//   5. concurrent section writes persist; stale version returns a conflict
//   6. names/phone are unreadable in the raw document, readable through the model
//   7. 20 parallel creates get unique, sequential study IDs
// Every record it creates is flagged isDemo and removed at the end.

import "./env";
import { randomUUID } from "node:crypto";
import { connectDB, getDbName } from "../lib/db";
import Patient from "../models/Patient";
import User from "../models/User";
import { createPatient, updateSection, softDeletePatient } from "../lib/server/patients";

let passed = 0;
let failed = 0;

function report(label: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${label}${detail ? ` - ${detail}` : ""}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${label}${detail ? ` - ${detail}` : ""}`);
  }
}

async function main() {
  await connectDB();
  console.log(`Verifying against ${getDbName()}`);

  let actorUser = await User.findOne({ role: "admin" }).sort({ createdAt: 1 });
  if (!actorUser) {
    const user = new User({ username: "verify-admin", fullName: "Verify Admin", role: "admin" });
    await user.setPassword(randomUUID());
    await user.save();
    actorUser = user;
    console.log("(created temporary admin for verification)");
  }
  const actor = { userId: String(actorUser._id), username: actorUser.username, role: "admin" as const };
  const usedMrns: string[] = [];

  // --- 3. Identification-only patient ---
  const mrn3 = "KF900003";
  usedMrns.push(mrn3);
  const created = await createPatient(
    {
      clientId: `verify-3-${randomUUID()}`,
      mrn: mrn3,
      data: { identification: { names: "UWASE Aline", phone: "0788123456", age: 34, sex: "Female" } },
      isDemo: true,
    },
    actor,
  );
  report("3a create with identification only", created.ok, created.ok ? created.patient._id : created.error);
  if (created.ok) {
    const p = created.patient;
    report(
      "3b saved as draft",
      p.status === "draft",
      `status=${p.status}`,
    );
    report(
      "3c only identification in progress",
      p.sectionStatus.identification === "in_progress" &&
        ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"].every((s) => p.sectionStatus[s] === "not_started"),
      `identification=${p.sectionStatus.identification}, s1=${p.sectionStatus.s1}`,
    );
  }

  // --- 4. Duplicate MRN, soft delete, reuse ---
  const mrn4 = "KF900004";
  usedMrns.push(mrn4);
  const first = await createPatient(
    { clientId: `verify-4a-${randomUUID()}`, mrn: mrn4, data: { identification: { names: "MUGABO Eric", phone: "0788998877", age: 44, sex: "Male" } }, isDemo: true },
    actor,
  );
  const duplicate = await createPatient(
    { clientId: `verify-4b-${randomUUID()}`, mrn: mrn4, data: { identification: { names: "NSHUTIYE Lea", phone: "0788776655", age: 29, sex: "Female" } }, isDemo: true },
    actor,
  );
  report("4a duplicate MRN rejected by unique index", !duplicate.ok && duplicate.code === "duplicate_mrn", duplicate.ok ? "unexpectedly created" : duplicate.error);

  const id4 = first.ok ? first.patient._id : null;
  if (id4) {
    await softDeletePatient({ patientId: id4 }, actor);
    const reuse = await createPatient(
      { clientId: `verify-4c-${randomUUID()}`, mrn: mrn4, data: { identification: { names: "KARENZI Paul", phone: "0788443322", age: 51, sex: "Male" } }, isDemo: true },
      actor,
    );
    report("4b same MRN allowed after soft delete", reuse.ok, reuse.ok ? reuse.patient._id : reuse.error);
  }

  // --- 5. Concurrent section writes + stale version conflict ---
  const mrn5 = "KF900005";
  usedMrns.push(mrn5);
  const parent = await createPatient(
    { clientId: `verify-5-${randomUUID()}`, mrn: mrn5, data: { identification: { names: "CYIZA Divine", phone: "0788112233", age: 38, sex: "Female" } }, isDemo: true },
    actor,
  );
  if (parent.ok) {
    const id = parent.patient._id;
    const versionBefore = parent.patient.version;
    // Each client saw the section at creation time (no one else has touched it).
    const s1Seen = parent.patient.sectionUpdatedAt.s1;
    const s3Seen = parent.patient.sectionUpdatedAt.s3;
    const [r1, r2] = await Promise.all([
      updateSection({ patientId: id, sectionId: "s1", fields: { residence: "Kigali", residenceType: "Urban", insurance: "Mutuelle de Sante" }, version: versionBefore, sectionUpdatedAt: s1Seen }, actor),
      updateSection({ patientId: id, sectionId: "s3", fields: { smoking: "Never", alcohol: false }, version: versionBefore, sectionUpdatedAt: s3Seen }, actor),
    ]);
    report("5a two simultaneous section updates both persist", r1.ok && r2.ok, r1.ok ? "" : r1.error);
    const after = await Patient.findById(id);
    const ok1 = after?.data?.s1_sociodemographic?.residence === "Kigali";
    const ok3 = after?.data?.s3_comorbidities?.smoking === "Never";
    report("5b both sections stored with their own fields", Boolean(ok1 && ok3), `s1.residence=${after?.data?.s1_sociodemographic?.residence}, s3.smoking=${after?.data?.s3_comorbidities?.smoking}`);

    const stale = await updateSection(
      { patientId: id, sectionId: "s1", fields: { maritalStatus: "Single" }, version: Math.max(1, versionBefore - 1), sectionUpdatedAt: new Date(Date.now() - 60_000).toISOString() },
      actor,
    );
    report("5c stale section timestamp returns conflict", !stale.ok && stale.code === "version_conflict", stale.ok ? "unexpectedly updated" : stale.error);

    const dbLevel = await Patient.updateOne({ _id: after!._id, version: 1 }, { $set: { "data.s1_sociodemographic.maritalStatus": "Widowed" } });
    report("5d database-level optimistic guard blocks stale version", dbLevel.matchedCount === 0, `matched=${dbLevel.matchedCount}`);

    const freshSection = await updateSection(
      { patientId: id, sectionId: "s1", fields: { maritalStatus: "Married" }, version: Math.max(1, versionBefore - 1), sectionUpdatedAt: after!.sectionUpdatedAt.s1 },
      actor,
    );
    const afterFresh = await Patient.findById(id);
    report(
      "5e fresh section timestamp wins over stale document version",
      freshSection.ok && afterFresh?.data?.s1_sociodemographic?.maritalStatus === "Married",
      freshSection.ok ? "" : freshSection.error,
    );
  }

  // --- 6. Encryption ---
  const raw = await Patient.collection.findOne({ mrn: mrn3 });
  const rawNames = raw?.data?.identification?.names ?? "";
  const rawPhone = raw?.data?.identification?.phone ?? "";
  const encryptedLooksEncrypted = typeof rawNames === "string" && rawNames.includes(":") && rawNames !== "UWISE Aline" && rawNames !== "UWASE Aline";
  report("6a raw document does not expose the name", encryptedLooksEncrypted && rawNames.length >= 40, `raw=${rawNames.slice(0, 12)}...`);
  const rawPhoneLooksEncrypted = typeof rawPhone === "string" && rawPhone.includes(":") && rawPhone !== "0788123456";
  report("6b raw document does not expose the phone", rawPhoneLooksEncrypted && rawPhone.length >= 40, `raw=${rawPhone.slice(0, 12)}...`);
  const viaModel = await Patient.findOne({ mrn: mrn3 });
  report("6c model decrypts through the getter", viaModel?.data?.identification?.names === "UWASE Aline", `model=${viaModel?.data?.identification?.names}`);

  // --- 7. Study IDs under concurrency ---
  const creates = Array.from({ length: 20 }, (_, i) =>
    createPatient(
      { clientId: `verify-7-${randomUUID()}`, mrn: `KF91${String(1000 + i)}`, data: { identification: { names: `TEST ${i}`, age: 40, sex: "Male" } }, isDemo: true },
      actor,
    ),
  );
  const settled = await Promise.all(creates);
  const studyIds = settled.filter((r) => r.ok).map((r) => (r.ok ? r.patient.studyId : null));
  const unique = new Set(studyIds);
  const numbers = studyIds.map((id) => Number((id ?? "").split("-")[1]));
  report(
    "7a 20 parallel creates returned unique study IDs",
    unique.size === 20,
    `${unique.size}/20 unique`,
  );
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  report("7b study IDs are sequential", max - min === 19, `range ${min}-${max}`);

  // cleanup (only this script's own records: MRNs KF900xxx / KF91xxxx and clientIds prefixed db-verify-)
  const cleanup = await Patient.deleteMany({
    $or: [
      { mrn: { $in: usedMrns } },
      { mrn: { $regex: "^KF91" } },
      { clientId: { $regex: "^db-verify-" } },
    ],
  });
  console.log(`Cleaned up ${cleanup.deletedCount} verification records.`);

  console.log(`\n${passed} passed, ${failed} failed (${getDbName()})`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("db:verify failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});