/** Web app manifest: what makes Primer installable from Chrome on Android. */
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Primer: Mandarin Tutor",
    short_name: "Primer",
    description: "15 minutes a day of stories, feedback and spaced review.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f7fb",
    theme_color: "#ffffff",
    lang: "en",
    categories: ["education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Start today's 15", url: "/session", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Rip through cards", url: "/cards/rip", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
