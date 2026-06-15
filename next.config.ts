import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["@react-pdf/renderer", "pino", "mysql2"],
  },
  serverActions: {
    allowedOrigins: ["climagile.fr", "www.climagile.fr"],
  },
  // Disable telemetry
  productionBrowserSourceMaps: false,
};

export default nextConfig;
