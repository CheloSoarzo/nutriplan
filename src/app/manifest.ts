import type { MetadataRoute } from "next";

// Manifest PWA (instalable en el teléfono). Iconos en public/brand.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "eat4fun",
    short_name: "eat4fun",
    description: "Nutrición adaptada a tu entrenamiento. Prototipo con datos ficticios.",
    lang: "es-CL",
    start_url: "/hoy",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0b0a",
    theme_color: "#0a0b0a",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
