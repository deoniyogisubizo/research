// npm run passcode:hash -- 1234
// Prints the value for AUTH_PASSCODE_HASH: the bcrypt hash (cost 12) of a
// digit-only passcode, to store in the host environment (Vercel project
// settings / .env.local). The plain passcode is never stored anywhere.

import bcrypt from "bcryptjs";
import { isValidPasscode } from "../lib/passcode";

async function main() {
  const passcode = process.argv.slice(2).join("").trim();
  if (!isValidPasscode(passcode)) {
    console.error("Usage: npm run passcode:hash -- <passcode>  (digits only, at least 4)");
    process.exit(1);
  }
  const hash = await bcrypt.hash(passcode, 12);
  // Base64 because the "$" characters in a bcrypt hash are expanded away by
  // .env file parsers, which would silently empty the variable. Dashboards
  // such as Vercel store the raw value literally and can use AUTH_PASSCODE_HASH.
  const base64 = Buffer.from(hash, "utf8").toString("base64");
  console.log("");
  console.log("Add these to the host environment (Vercel -> Project Settings -> Environment Variables):");
  console.log("");
  console.log(`AUTH_PASSCODE_HASH_B64=${base64}`);
  console.log("");
  console.log("Optional, to keep the session identity in sync with the database account:");
  console.log("AUTH_PASSCODE_USER=admin");
  console.log("AUTH_PASSCODE_NAME=<full name>");
  console.log("AUTH_PASSCODE_ROLE=admin");
  console.log("AUTH_PASSCODE_USER_ID=<the account's _id from the users collection>");
  console.log("");
}

main().catch((error) => {
  console.error("passcode:hash failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});