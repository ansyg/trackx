export default function manifest() {
  return {
    name: "BillSoft Device Tracking",
    short_name: "BillSoft",
    description: "Share your work location with your company manager.",
    start_url: "/?device",
    scope: "/",
    display: "standalone",
    background_color: "#0b2230",
    theme_color: "#0a7c6c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
