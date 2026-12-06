// MongoDB counter model for server-side monotonic ID generation.

import { model, models, Schema, type Document } from "mongoose";

const CounterSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: Number, required: true, default: 0 },
  },
  { versionKey: false },
);

interface CounterDoc extends Document {
  key: string;
  value: number;
}

const Counter = models.Counter ?? model<CounterDoc>("Counter", CounterSchema, "counters");

/** Atomically increment and return the next value for a counter key. */
export async function nextSequence(key: string): Promise<number> {
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { value: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean<{ value: number }>();
  return counter?.value ?? 1;
}

/** Format a study ID from the counter (e.g., RHD001, RHD002). */
export function formatStudyId(num: number): string {
  return `RHD${String(num).padStart(3, "0")}`;
}

export default Counter;