import type { MetadataRoute } from "next";

/*
 * Installable on Android (Chrome → Install app). share_target puts "Toksmimi Products" in the
 * share menu: WhatsApp → select photos → Share → Toksmimi Products. public/sw.js receives them.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Toksmimi Products",
    short_name: "Toksmimi",
    description: "Turn product photos from WhatsApp into draft listings on Toksmimi Foods.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#FBF8F2",
    theme_color: "#1F5B3A",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: { title: "title", text: "text", url: "url", files: [{ name: "photos", accept: ["image/*"] }] },
    },
  };
}
