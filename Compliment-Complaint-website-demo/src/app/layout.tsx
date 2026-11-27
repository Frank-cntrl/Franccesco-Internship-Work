import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Jotto — Turn Raw Feedback Into Actionable Reports",
  description:
    "Submit complaints or compliments via video, audio, or text. Jotto's AI transforms messy input into clear, structured reports.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
