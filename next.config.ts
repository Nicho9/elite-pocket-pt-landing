import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
