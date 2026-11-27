import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Jotto - Secure Emergency Video",
  description: "E2E encrypted emergency video streaming app",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
