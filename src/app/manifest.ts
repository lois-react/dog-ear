import type { MetadataRoute } from "next";

// Lets people add Dog-ear to their home screen and open it like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dog-ear",
    short_name: "Dog-ear",
    description: "Track your books, save the lines you love, and read with friends without spoilers.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#EFE9DF",
    theme_color: "#EFE9DF",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
