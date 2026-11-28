import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@fontsource/noto-sans-devanagari", "pdfkit", "pdf-parse"],
  outputFileTracingIncludes: {
    "/api/cases/*/documents": [
      "./node_modules/@napi-rs/canvas/**/*",
      "./node_modules/@napi-rs/canvas-*/**/*",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
    ],
    "/api/cases/*/report/*/pdf": [
      "./node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-{400,700}-normal.woff",
      "./node_modules/@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-{400,700}-normal.woff",
    ],
  },
};

export default nextConfig;
