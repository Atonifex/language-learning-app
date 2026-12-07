/**
 * Root layout: metadata, PWA wiring (manifest + Serwist service worker) and the
 * client providers. Fonts come from the system CJK stack so the first paint never
 * waits on a font download (spec: open in under 2 seconds).
 */
import type { Metadata, Viewport } from "next";
import { SerwistProvider } from "@serwist/turbopack/react";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Primer",
  description: "Your personal Mandarin tutor: 15 minutes a day, stories, and feedback on everything you say.",
  applicationName: "Primer",
  appleWebApp: { capable: true, title: "Primer", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* The service worker is off in `next dev` so hot reload never serves stale code. */}
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"}>
          <Providers>{children}</Providers>
        </SerwistProvider>
      </body>
    </html>
  );
}
