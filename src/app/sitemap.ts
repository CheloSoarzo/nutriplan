import type { MetadataRoute } from "next";

const BASE = process.env.BETTER_AUTH_URL || "https://eat4fun.cl";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${BASE}/ciencia`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/privacidad`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/terminos`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
