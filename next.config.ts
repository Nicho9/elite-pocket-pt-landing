import type { NextConfig } from "next";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Only reviewed recordings belong here. Discover them at build time so the
// browser makes no probes for unpublished media, even when an offer expands.
const directory = join(process.cwd(), "public", "videos", "coaching");
const coachingFiles = existsSync(directory)
  ? readdirSync(directory, { withFileTypes: true })
      .filter(file => file.isFile() && /^[a-z0-9-]+\.(mp4|vtt)$/.test(file.name) &&
        statSync(join(directory, file.name)).size > 0)
      .map(file => file.name)
  : [];

const nextConfig: NextConfig = {
  env: { EPPT_COACHING_FILES: coachingFiles.join(",") },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
      ...[
        "/admin/:path*",
        "/48-hour-analysis/:path*",
        "/account/:path*",
        "/api/:path*",
        "/cancellation-feedback/:path*",
        "/consultations/register/:path*",
        "/consultations/confirm/:path*",
        "/checkout/:path*",
        "/vip-coaching/:path*",
        "/login/:path*",
        "/reset-password/:path*",
        "/delete-account/:path*",
      ].map((source) => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      })),
    ];
  },

  outputFileTracingIncludes: {
    '/api/consultations/*': ['./public/fonts/Geist-Regular.ttf', './public/elite-pocket-pt-hero-overlay-cropped.png'],
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
};

export default nextConfig;
