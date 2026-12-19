import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Default server-action body limit (1MB) is too small for a recipe
    // photo upload (src/app/actions.ts scanRecipePhoto). Set above the
    // action's own 8MB file-size check to leave headroom for multipart
    // overhead, so an at-the-limit photo fails with our friendly message
    // instead of a generic body-too-large error from Next itself.
    serverActions: { bodySizeLimit: "10mb" },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
