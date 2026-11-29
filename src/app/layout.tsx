import type { Metadata } from "next";
import type { ReactNode } from "react";

import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";

import "./globals.css";

export const metadata: Metadata = {
  title: "NyaayVaad — Legal case intake & citation-verified research",
  description:
    "Organise case facts, retrieve primary Indian statutes and judgments, and generate independently verified legal research briefs.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
