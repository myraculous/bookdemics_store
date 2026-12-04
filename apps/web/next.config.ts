import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@bookdemics/core", "@bookdemics/db", "@bookdemics/ui"],
  poweredByHeader: false,
  serverExternalPackages: ["postgres", "exceljs", "mammoth"],
  // Booklist uploads go through server actions (audio up to 25 MB, ADR-003).
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default config;
