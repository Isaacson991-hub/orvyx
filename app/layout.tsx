import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { ServiceWorkerRegister, ThemeScript } from "@/components/theme-script";

const siteUrl = (() => {
  try {
    return new URL(process.env.ORVYX_APP_ORIGIN || "https://orvyx-b20gfr.freebuff.site");
  } catch {
    return new URL("https://orvyx-b20gfr.freebuff.site");
  }
})();

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: "ORVYX — Autonomous Intelligence Platform",
    template: "%s · ORVYX",
  },
  description:
    "Plataforma de inteligência artificial autônoma e modular: motor local determinístico, nove agentes especializados, memória persistente e Fios de Intenção. Funciona sem chaves de API.",
  applicationName: "ORVYX",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "ORVYX", statusBarStyle: "black-translucent" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "ORVYX",
    title: "ORVYX — Autonomous Intelligence Platform",
    description: "Inteligência que executa: motor local, nove agentes, memória persistente e Fios de Intenção.",
    url: "/",
  },
  twitter: {
    card: "summary",
    title: "ORVYX — Autonomous Intelligence Platform",
    description: "Inteligência que executa: motor local, nove agentes, memória persistente e Fios de Intenção.",
  },
};

export const viewport: Viewport = {
  themeColor: "#060609",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" data-theme="obsidian" data-accent="violet" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
