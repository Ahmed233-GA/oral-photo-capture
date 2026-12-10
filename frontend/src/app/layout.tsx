import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Guided Oral Photo Capture",
  description:
    "Clinical guided dental and mouth photo capture module with reference poses, live webcam capture, and secure PostgreSQL storage.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
