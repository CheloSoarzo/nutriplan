import type { NextConfig } from "next";

// Cabeceras de seguridad propias (SEG-12). La CSP es mínima a propósito (marcos, base y objetos): una política
// completa de scripts necesita nonces y probar OCR (wasm/worker) y pagos; queda para la fase de preparación comercial.
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=15552000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // pdfkit lee sus fuentes y datos desde node_modules en tiempo de ejecución: no se empaqueta (fase C2).
  serverExternalPackages: ["pdfkit"],
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default nextConfig;
