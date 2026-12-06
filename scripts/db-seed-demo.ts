// npm run db:seed:demo - 30 realistic demo patients (blocked in production).

import "./env";
import { connectDB, getDbName } from "../lib/db";
import Patient from "../models/Patient";
import User from "../models/User";
import { generateDemoPatients } from "./demo-data";
import { createPatient } from "../lib/server/patients";

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("db:seed:demo is blocked when NODE_ENV=production.");
    process.exit(1);
  }
  await connectDB();
  const actorUser = await User.findOne({ role: "admin" }).sort({ createdAt: 1 });
  if (!actorUser) {
    console.error("db:seed:demo stopped: create an admin user first (npm run db:seed).");
    process.exit(1);
  }
  const actor = { userId: String(actorUser._id), username: actorUser.username, role: "admin" as const };

  const existing = await Patient.countDocuments({ isDemo: true });
  if (existing > 0) {
    console.log(`${existing} demo records already exist; skipping. Run npm run db:clear-demo first to regenerate.`);
    process.exit(0);
  }

  const records = generateDemoPatients(30);
  let created = 0;
  for (const record of records) {
    const result = await createPatient({ clientId: record.clientId, mrn: record.mrn, data: record.data, isDemo: true }, actor);
    if (!result.ok) {
      console.error(`Skipped ${record.mrn}: ${result.error}`);
      continue;
    }
    created += 1;
  }
  console.log(`Created ${created} demo patients on ${getDbName()}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("db:seed:demo failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});