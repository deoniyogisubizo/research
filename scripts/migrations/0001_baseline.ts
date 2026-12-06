// Migration 0001: baseline. Every patient document carries schemaVersion so a
// future questionnaire change can be migrated safely.

import Patient from "../../models/Patient";

export const migration = {
  id: "0001_baseline",
  description: "Stamp schemaVersion on every patient document",
  async up(): Promise<string> {
    const result = await Patient.updateMany({ schemaVersion: { $exists: false } }, { $set: { schemaVersion: 1 } });
    return `updated ${result.modifiedCount} documents`;
  },
};