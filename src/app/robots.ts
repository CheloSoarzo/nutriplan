import type { MetadataRoute } from "next";

// Solo el sitio público se indexa. La app (datos personales) y la API quedan fuera.
const BASE = process.env.BETTER_AUTH_URL || "https://eat4fun.cl";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/ciencia", "/privacidad", "/terminos"],
      disallow: ["/api/", "/hoy", "/plan", "/diario", "/progreso", "/ajustes", "/juntos", "/documentos", "/compras", "/despensa", "/meal-prep", "/vida-real", "/registro", "/comida", "/asistente", "/anamnesis", "/personalidad", "/cuenta", "/entrar", "/org/", "/dev/"],
    },
    sitemap: `${BASE}/sitemap.xml`,
  };
}
