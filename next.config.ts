import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@fontsource/noto-sans-devanagari", "pdfkit"],
};

export default nextConfig;
