// Sets the clinic passcode for an account (bcrypt hash, cost 12).
// Usage: PASSCODE=1234 npm run db:set-passcode [username]
// Without a username the primary admin is used.

import "./env";
import { connectDB, getDbName } from "../lib/db";
import User from "../models/User";
import { PASSCODE_HINT, isValidPasscode } from "../lib/passcode";

async function main() {
  const passcode = process.env.PASSCODE;
  const username = process.argv[2]?.trim().toLowerCase();
  if (!passcode) {
    console.error("db:set-passcode stopped: set PASSCODE in the environment.");
    process.exit(1);
  }
  if (!isValidPasscode(passcode)) {
    console.error(`db:set-passcode stopped: PASSCODE must be ${PASSCODE_HINT}.`);
    process.exit(1);
  }
  await connectDB();
  const user = username
    ? await User.findOne({ username })
    : await User.findOne({ role: "admin", active: true }).sort({ createdAt: 1 });
  if (!user) {
    console.error("db:set-passcode stopped: no matching active account.");
    process.exit(1);
  }
  await user.setPassword(passcode);
  await user.save();
  console.log(`Passcode updated for "${user.username}" on ${getDbName()}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error("db:set-passcode failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});