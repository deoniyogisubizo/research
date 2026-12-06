// Reads the global custom-question configuration. Used by Settings, the
// record pages and the finish endpoint.

import FormSettings from "@/models/FormSettings";
import { normalizeCustomQuestions, type CustomQuestion } from "@/lib/custom-questions";

export async function loadFormQuestions(): Promise<CustomQuestion[]> {
  const doc = await FormSettings.findOne({ key: "default" }).lean();
  return normalizeCustomQuestions((doc as any)?.questions ?? []);
}
