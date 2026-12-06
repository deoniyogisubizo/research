// npm run db:indexes - creates/updates every index and lists the result.
// Run this once in production (autoIndex is disabled there).

import "./env";
import { connectDB, getDbName } from "../lib/db";
import Patient from "../models/Patient";
import User from "../models/User";
import AuditLog from "../models/AuditLog";
import Export from "../models/Export";
import SyncLog from "../models/SyncLog";
import Counter from "../models/Counter";
import FormSettings from "../models/FormSettings";

async function listIndexes(name: string, model: any) {
  const indexes = await model.collection.indexes();
  console.log(`${name}:`);
  for (const index of indexes) {
    const keys = Object.entries(index.key ?? {})
      .map(([key, dir]) => `${key}:${dir}`)
      .join(", ");
    const flags = [
      index.unique ? "unique" : "",
      index.sparse ? "sparse" : "",
      index.partialFilterExpression ? `partial=${JSON.stringify(index.partialFilterExpression)}` : "",
      index.expireAfterSeconds !== undefined ? `ttl:${index.expireAfterSeconds}s` : "",
      index.collation ? `collation:${index.collation.locale}/strength${index.collation.strength}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    console.log(`  - ${index.name} [${keys}]${flags ? ` (${flags})` : ""}`);
  }
}

async function main() {
  await connectDB();
  await User.syncIndexes();
  await Patient.syncIndexes();
  await AuditLog.syncIndexes();
  await Export.syncIndexes();
  await SyncLog.syncIndexes();
  await Counter.syncIndexes();
  await FormSettings.syncIndexes();
  console.log(`Indexes ensured on ${getDbName()}`);
  await listIndexes("users", User);
  await listIndexes("patients", Patient);
  await listIndexes("auditlogs", AuditLog);
  await listIndexes("exports", Export);
  await listIndexes("synclog", SyncLog);
  await listIndexes("formsettings", FormSettings);
}

main().catch((error) => {
  console.error("db:indexes failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});