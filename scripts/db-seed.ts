// npm run db:seed - creates the first admin user from SEED_ADMIN_USER and
// SEED_ADMIN_PASSCODE (SEED_ADMIN_PASSWORD is accepted as a legacy alias).
// Stops with a clear error if either is missing: there is no default passcode.

import "./env";
import { connectDB, getDbName } from "../lib/db";
import User from "../models/User";
import { PASSCODE_HINT, isValidPasscode } from "../lib/passcode";

async function main() {
  const username = process.env.SEED_ADMIN_USER?.trim();
  const passcode = process.env.SEED_ADMIN_PASSCODE ?? process.env.SEED_ADMIN_PASSWORD;
  if (!username || !passcode) {
    console.error(
      "db:seed stopped: SEED_ADMIN_USER and SEED_ADMIN_PASSCODE must be set in .env.local (no default passcode is used).",
    );
    process.exit(1);
  }
  if (!isValidPasscode(passcode)) {
    console.error(`db:seed stopped: SEED_ADMIN_PASSCODE must be ${PASSCODE_HINT}.`);
    process.exit(1);
  }
  await connectDB();
  const existing = await User.findOne({ username: username.toLowerCase() });
  if (existing) {
    console.error(`db:seed stopped: user "${username}" already exists.`);
    process.exit(1);
  }
  const user = new User({
    username,
    fullName: process.env.SEED_ADMIN_FULLNAME ?? "System Administrator",
    role: "admin",
    active: true,
  });
  await user.setPassword(passcode);
  await user.save();
  console.log(`Admin user "${username}" created on ${getDbName()}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("db:seed failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});