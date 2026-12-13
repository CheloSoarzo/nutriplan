import type { MetadataRoute } from "next";

// Manifest PWA (fase D). Se instala en teléfonos, tablets y computadores con la MISMA cuenta y datos (no es otra app).
// Íconos oficiales en public/brand. Orientación libre: tablets y escritorio también la usan en horizontal.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "eat4fun",
    short_name: "eat4fun",
    description: "Come. Disfruta. Evoluciona. Tu alimentación se adapta a tu vida.",
    lang: "es-CL",
    dir: "ltr",
    start_url: "/hoy?fuente=app",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0a0b0a",
    theme_color: "#0a0b0a",
    categories: ["health", "food", "lifestyle"],
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Registrar comida", url: "/registro", icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }] },
      { name: "Mi minuta", url: "/plan", icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }] },
      { name: "Lista de compras", url: "/compras", icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
