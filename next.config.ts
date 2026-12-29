import type { NextConfig } from "next";

const allowedDevOrigins = process.env.ORVYX_ALLOWED_DEV_ORIGIN ? [process.env.ORVYX_ALLOWED_DEV_ORIGIN] : [];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  allowedDevOrigins,
  // OpenNext 1.20.12 copies the workerd build only for packages listed here.
  // pg-cloudflare exposes its Workers socket via the "workerd" export condition.
  serverExternalPackages: ["pg-cloudflare"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
