import "leaflet/dist/leaflet.css";
import "./style.css";
export const metadata = { title: "BillSoft • TrackX" };
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
