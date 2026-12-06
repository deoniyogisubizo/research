import type { SectionDef } from "../types";

export const identification: SectionDef = {
  id: "identification",
  title: "Patient Identification",
  dataKey: "identification",
  fields: [
    {
      key: "names",
      q: 1,
      label: "Names",
      kind: "text",
      required: true,
      encrypted: true,
    },
    {
      key: "mrn",
      q: 2,
      label: "Hospital ID (MRN)",
      kind: "text",
      required: true,
    },
    {
      key: "phone",
      q: 3,
      label: "Telephone number",
      kind: "text",
      encrypted: true,
    },
    {
      key: "age",
      q: 4,
      label: "Age",
      kind: "number",
      min: 0,
      max: 110,
      required: true,
    },
    {
      key: "sex",
      q: 5,
      label: "Sex",
      kind: "radio",
      required: true,
      stacked: true,
      options: [
        { value: "Male", label: "Male" },
        { value: "Female", label: "Female" },
      ],
    },
  ],
};