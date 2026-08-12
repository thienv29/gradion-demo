import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Book Illustration Studio",
  description: "Gradion take-home assessment"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
