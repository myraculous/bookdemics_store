import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Bookdemics — Books for schools and readers in Nigeria", template: "%s · Bookdemics" },
  description: "Find the right edition, check stock and order textbooks, literature and exam prep. Bulk orders for schools.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FBF8F1" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-NG">
      <body className="min-h-screen antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
