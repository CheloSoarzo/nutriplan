import type { MetadataRoute } from "next";

// Manifest PWA (instalable en el teléfono). Iconos en src/app/icon.svg.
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
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
