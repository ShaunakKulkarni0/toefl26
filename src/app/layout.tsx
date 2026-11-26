import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ShellAppFrame } from "@/ui/components/shell_app_frame";
import "./globals.css";

export const metadata: Metadata = {
  title: "TOEFL26 Trainer",
  description: "Local-first 2026 TOEFL iBT preparation tool",
};

/** Minimal server root layout delegating shell chrome to ShellAppFrame. */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <ShellAppFrame>{children}</ShellAppFrame>
      </body>
    </html>
  );
}
