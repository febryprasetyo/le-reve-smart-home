import type { MetadataRoute } from "next";

/** Identitas aplikasi saat dashboard dipasang di layar utama HP, tablet, atau komputer. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Le Rêve Smart Home",
    short_name: "Le Rêve",
    description: "Pantau dan kendalikan rumah Anda",
    lang: "id",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3ece1",
    theme_color: "#f3ece1",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Latar penuh dengan logo di zona aman, supaya Android bebas memotong bentuknya.
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
