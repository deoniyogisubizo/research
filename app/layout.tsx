import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ThemeScript } from "@/components/ThemeScript";
import { Providers } from "@/components/Providers";
import { IdleGuard } from "@/components/IdleGuard";
import { ServiceWorkerCleanup } from "@/components/ServiceWorkerCleanup";

// Self-hosted IBM Plex (latin subset) through next/font/local so the build
// never depends on the Google Fonts network.
const plexSans = localFont({
  src: [
    {
      path: "../fonts/ibm-plex-sans-latin.woff2",
      weight: "400 500 600",
      style: "normal",
    },
  ],
  variable: "--font-plex-sans",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

const plexMono = localFont({
  src: [
    {
      path: "../fonts/ibm-plex-mono-latin.woff2",
      weight: "400 500",
      style: "normal",
    },
  ],
  variable: "--font-plex-mono",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

export const metadata: Metadata = {
  title: "RHD Surgery Data Entry",
  description:
    "Preoperative Pulmonary Hypertension and Early Outcomes After RHD Surgery in Rwanda - King Faisal Hospital",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "RHD Data Entry" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1E293B",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>
        <ServiceWorkerCleanup />
        <Providers>
          <IdleGuard>{children}</IdleGuard>
        </Providers>
      </body>
    </html>
  );
}