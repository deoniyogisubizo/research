import { readFileSync } from "node:fs";
import mongoose from "mongoose";
const env = Object.fromEntries(
  readFileSync("/home/zablab/intech/doctor/myresearch/.env.local", "utf8").split("\n").filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB });
const cutoff = new Date(Date.now() - 2 * 3600 * 1000);
const mine = await mongoose.connection.db.collection("patients").find({ clientId: /^C/ }).sort({ createdAt: 1 }).toArray();
const toDelete = mine.filter((p) => new Date(p.createdAt) > cutoff);
console.log("deleting test patients:", toDelete.map((p) => p.clientId).join(", "));
const r = await mongoose.connection.db.collection("patients").deleteMany({ clientId: { $in: toDelete.map((p) => p.clientId) } });
console.log("deleted:", r.deletedCount);
await mongoose.disconnect();
