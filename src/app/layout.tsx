import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { PrototypeProvider } from "@/components/prototype-provider";
import { AssistantProvider } from "@/components/assistant-provider";
import { PwaRegister } from "@/components/pwa";
import { InstallPrompt } from "@/components/install-prompt";
import { ResumeRefresh } from "@/components/resume-refresh";

// Inter variable (OFL 1.1, subconjunto latino, ~48 KB), la misma familia de los PDF. Licencia en src/app/fonts.
const inter = localFont({ src: "./fonts/inter-latin-wght.woff2", variable: "--font-inter", display: "swap", weight: "100 900" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BETTER_AUTH_URL || "https://eat4fun.cl"),
  title: { default: "eat4fun · Come. Disfruta. Evoluciona.", template: "%s · eat4fun" },
  applicationName: "eat4fun",
  description: "Organiza tu alimentación, disfruta lo que te gusta y adapta tus comidas a tu rutina con una plataforma diseñada para la vida real.",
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
    <html lang="es-CL" suppressHydrationWarning className={inter.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh font-sans">
        <PrototypeProvider>
          <AssistantProvider>{children}</AssistantProvider>
          <PwaRegister />
          <InstallPrompt />
          <ResumeRefresh />
        </PrototypeProvider>
      </body>
    </html>
  );
}
