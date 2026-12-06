// Atomic counter used to generate study IDs (RHD-0001) safely under concurrency.

import { model, models, Schema } from "mongoose";

const CounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false },
);

const Counter = models.Counter ?? model("Counter", CounterSchema);

export async function nextSequence(name: string): Promise<number> {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  return doc.seq;
}

export async function formatStudyId(seq: number): Promise<string> {
  return `RHD-${String(seq).padStart(4, "0")}`;
}

export default Counter;