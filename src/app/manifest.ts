import type { MetadataRoute } from "next";
import { APP_DESCRIPTION, APP_NAME } from "@/config/app";

// Lets people add Pagecove to their home screen and open it like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Any way round, so an iPad held sideways shows two pages like an open book.
    orientation: "any",
    background_color: "#EFE9DF",
    theme_color: "#EFE9DF",
    icons: [
      { src: "/brand/pagecove-icon-black-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/pagecove-icon-black-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/pagecove-icon-black-1024.png", sizes: "1024x1024", type: "image/png" },
      { src: "/brand/pagecove-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
