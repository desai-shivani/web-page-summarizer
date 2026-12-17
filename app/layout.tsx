import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Web page summarizer",
  description: "Get a short summary of any article or blog post.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
