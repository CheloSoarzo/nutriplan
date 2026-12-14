import type { NextConfig } from "next";

// Cabeceras de seguridad propias (SEG-12). Fase E1: CSP completa con orígenes propios. Sin nonces todavía:
// Next necesita 'unsafe-inline' para sus scripts de hidratación y el tema; 'wasm-unsafe-eval' y blob: son para el
// OCR local (tesseract.js en un worker). Las imágenes externas solo por https (foto de perfil de Google).
// Pagos: Mercado Pago se abre por redirección (no se incrusta), así que no necesita orígenes aquí.
const dev = process.env.NODE_ENV !== "production";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' blob: data:${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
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
    // Staging (fase E2): además de robots.txt, cabecera noindex en todas las respuestas.
    const staging = process.env.E4F_STAGING === "1" ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : [];
    return [{ source: "/:path*", headers: [...SECURITY_HEADERS, ...staging] }];
  },
};

export default nextConfig;
