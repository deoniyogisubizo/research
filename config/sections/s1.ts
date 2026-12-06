import type { SectionDef } from "../types";

export const s1: SectionDef = {
  id: "s1",
  num: 1,
  title: "Sociodemographic data (interview)",
  dataKey: "s1_sociodemographic",
  fields: [
    {
      key: "residence",
      q: 6,
      label: "Residence",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Kigali", label: "Kigali" },
        { value: "Northern", label: "Northern" },
        { value: "Southern", label: "Southern" },
        { value: "Eastern", label: "Eastern" },
        { value: "Western", label: "Western" },
        { value: "Foreign", label: "Foreign" },
      ],
    },
    {
      key: "residenceType",
      q: 7,
      label: "Residence Type",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Urban", label: "Urban" },
        { value: "Rural", label: "Rural" },
      ],
    },
    {
      key: "insurance",
      q: 8,
      label: "Health insurance",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Mutuelle de Sante", label: "Mutuelle de Santé" },
        { value: "RSSB/RAMA", label: "RSSB/RAMA" },
        { value: "MMI", label: "MMI" },
        { value: "Private/Other", label: "Private/Other" },
        { value: "None", label: "None" },
      ],
    },
    {
      key: "maritalStatus",
      q: 9,
      label: "Marital status",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Single", label: "Single" },
        { value: "Married", label: "Married" },
        { value: "Widowed", label: "Widowed" },
        { value: "Divorced", label: "Divorced" },
      ],
    },
    {
      key: "occupation",
      q: 10,
      label: "Primary Occupation",
      kind: "radio",
      stacked: true,
      options: [
        { value: "Labor", label: "Labor" },
        { value: "Formal employment", label: "Formal employment" },
        { value: "Self-employed/small business", label: "Self-employed/small business" },
        { value: "Student", label: "Student" },
        {
          value: "Unemployed/unable to work due to illness",
          label: "Unemployed/unable to work due to illness",
        },
      ],
    },
  ],
};