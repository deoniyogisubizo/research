// npm run migrate - applies pending numbered migrations and records them in the
// `migrations` collection so each one runs exactly once.

import "../env";
import { connectDB, getDbName } from "../../lib/db";
import mongoose from "mongoose";
import { migration as m0001 } from "./0001_baseline";

interface Migration {
  id: string;
  description: string;
  up: () => Promise<string>;
}

const MIGRATIONS: Migration[] = [m0001];

interface MigrationRecord {
  _id: string;
  appliedAt: Date;
  detail: string;
}

async function main() {
  await connectDB();
  const db = mongoose.connection.db!;
  const migrations = db.collection<MigrationRecord>("migrations");
  const applied = new Set(
    (await migrations.find({}, { projection: { _id: 1 } }).toArray()).map((doc) => String(doc._id)),
  );
  let ran = 0;
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    console.log(`Running ${migration.id}: ${migration.description}`);
    const detail = await migration.up();
    await migrations.insertOne({ _id: migration.id, appliedAt: new Date(), detail });
    ran += 1;
  }
  console.log(ran === 0 ? `No pending migrations on ${getDbName()}.` : `Applied ${ran} migration(s) on ${getDbName()}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("migrate failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});