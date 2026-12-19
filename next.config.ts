import type { NextConfig } from "next";

// Cache Components is off on purpose. The game is client-driven and every API
// route is dynamic, so the classic request-time model is simpler and safer.
const nextConfig: NextConfig = {};

export default nextConfig;
