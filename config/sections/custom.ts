import type { SectionDef } from "../types";

// Admin-defined questions rendered dynamically from global FormSettings. The
// registry entry has no static fields; the answers live under data.custom and
// are validated against the saved question list.
export const custom: SectionDef = {
  id: "custom",
  title: "Additional questions",
  dataKey: "custom",
  fields: [],
};
