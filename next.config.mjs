import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  exclude: [
    /\.map$/,
    /manifest$/,
    /\.png$/,
  ],
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: false,
  },
  output: "standalone",
  experimental: {
    serverActions: {
      bodySizeLimit: "2mb",
    },
    optimizePackageImports: ["lucide-react", "exceljs", "zod"],
  },
  // Reduce bundle by not including dev-only code
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
};

export default withSerwist(nextConfig);