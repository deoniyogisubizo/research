// npm run db:check - connect, ping, list collections.
// Prints the database name only; the URI is never printed.

import "./env";
import { connectDB, getDbName } from "../lib/db";

async function main() {
  const conn = await connectDB();
  const db = conn.connection.db;
  if (!db) throw new Error("No database handle");
  const ping = await db.command({ ping: 1 });
  if (!ping.ok) throw new Error("Ping failed");
  const collections = await db.listCollections().toArray();
  console.log(`Connected to ${getDbName()}`);
  if (collections.length === 0) {
    console.log("Collections: (none yet - run npm run db:indexes)");
  } else {
    console.log("Collections: " + collections.map((c) => c.name).sort().join(", "));
  }
  await conn.disconnect();
}

main().catch((error) => {
  console.error("db:check failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});