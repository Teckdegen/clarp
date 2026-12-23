import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  // the bot's welcome picture is read from disk, so it has to ship with the route
  outputFileTracingIncludes: { "/api/telegram": ["./src/assets/tg-welcome.jpg"] },
};

export default nextConfig;
