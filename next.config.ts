import type { NextConfig } from "next";

// Fase 1: prototipo local. Sin telemetría de terceros, sin servicios externos.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
