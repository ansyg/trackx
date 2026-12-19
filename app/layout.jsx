import "leaflet/dist/leaflet.css";
import "./style.css";
import { Manrope } from "next/font/google";
const font = Manrope({ subsets: ["latin"], display: "swap" });
export const metadata = {
  title: "BillSoft • TrackerX Enterprise",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "TrackerX", statusBarStyle: "black-translucent" },
};
export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0a7c6c" };
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body className={font.className}>{children}</body>
    </html>
  );
}
