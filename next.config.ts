import type { NextConfig } from "next";
import { apiOrigin } from "./config/api";
import { legacyRedirects } from "./config/routes";

// Dev server only: Next blocks /_next/* (scripts, HMR) for any origin other than localhost, so a page opened through a LAN IP
// (http://192.168.x.x:3000) renders but never hydrates -> no captcha, no API calls. Private ranges are allowed by default;
// add more hosts with DEV_ALLOWED_ORIGINS="host1,host2" in .env (restart the dev server after changing it).
const allowedDevOrigins = [
  "192.168.*.*",
  "10.*.*.*",
  ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`),
  "*.local",
  ...(process.env.DEV_ALLOWED_ORIGINS?.split(",").map((h) => h.trim()).filter(Boolean) ?? []),
];

const nextConfig: NextConfig = {
  allowedDevOrigins,
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  // Old static-site URLs (*.html) keep working and pass SEO value to the new routes.
  async redirects() {
    return Object.entries(legacyRedirects).map(([source, destination]) => ({
      source,
      destination,
      permanent: true,
    }));
  },
  // The browser only ever talks to this app; /api/* is forwarded to the Node backend (API_BASE_URL).
  // Same origin = the HttpOnly session cookie and CSRF header just work, and no CORS is needed.
  async rewrites() {
    return apiOrigin ? [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }] : [];
  },
  partialPrefetching: true,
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
