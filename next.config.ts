import type { NextConfig } from "next";

// Cache Components is off on purpose. The game is client-driven and every API
// route is dynamic, so the classic request-time model is simpler and safer.
const nextConfig: NextConfig = {
  // Lets `npm run dev` work inside a GitHub Codespace, where the page is opened
  // from a forwarded address instead of localhost. Development only.
  allowedDevOrigins: ["*.app.github.dev"],
};

export default nextConfig;
