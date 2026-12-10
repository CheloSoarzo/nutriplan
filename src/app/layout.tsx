import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PrototypeProvider } from "@/components/prototype-provider";
import { AssistantProvider } from "@/components/assistant-provider";

export const metadata: Metadata = {
  title: "eat4fun · Prototipo",
  applicationName: "eat4fun",
  description: "Prototipo navegable de eat4fun (Fase 1). Datos ficticios e IA simulada.",
  appleWebApp: { capable: true, title: "eat4fun", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0b0a" },
  ],
};

// Aplica el tema antes de pintar para evitar el parpadeo entre claro y oscuro.
const themeScript = `(function(){try{var t=localStorage.getItem('np-theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CL" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh font-sans">
        <PrototypeProvider>
          <AssistantProvider>{children}</AssistantProvider>
        </PrototypeProvider>
      </body>
    </html>
  );
}
