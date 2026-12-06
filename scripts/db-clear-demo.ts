// npm run db:clear-demo - removes every record flagged isDemo.

import "./env";
import { connectDB, getDbName } from "../lib/db";
import Patient from "../models/Patient";

async function main() {
  await connectDB();
  const result = await Patient.deleteMany({ isDemo: true });
  console.log(`Removed ${result.deletedCount} demo records from ${getDbName()}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("db:clear-demo failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});