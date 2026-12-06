import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RHD Surgery Data Entry",
    short_name: "RHD Entry",
    description:
      "Preoperative Pulmonary Hypertension and Early Outcomes After RHD Surgery in Rwanda - King Faisal Hospital",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#1E293B",
    orientation: "any",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}