import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocAssist AI — Intelligent Document Analysis",
  description: "Upload PDFs and contracts, ask questions, generate summaries, and extract structured data with AI.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
