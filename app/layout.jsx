import "leaflet/dist/leaflet.css";
import "./style.css";
import { Manrope } from "next/font/google";
const font = Manrope({ subsets: ["latin"], display: "swap" });
export const metadata = { title: "BillSoft • TrackerX Enterprise" };
export const viewport = { width: "device-width", initialScale: 1 };
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body className={font.className}>{children}</body>
    </html>
  );
}
