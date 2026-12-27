import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The Content-Security-Policy is set in src/proxy.ts because it changes on every request.
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    },
    // Nothing may be shown inside another page, except the lessons, which Kizbo itself frames.
    {
      source: "/:path((?!api/lessons/|api/admin/lessons/).*)",
      headers: [{ key: "X-Frame-Options", value: "DENY" }],
    },
    // Lessons run cut off from the rest of the site, so their fonts count as coming from elsewhere.
    { source: "/lesson-files/:file*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
