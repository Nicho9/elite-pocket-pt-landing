import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/api/consultations/*': ['./public/fonts/Geist-Regular.ttf', './public/elite-pocket-pt-hero-overlay-cropped.png'],
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
};

export default nextConfig;
