import { useRef, useEffect, useState } from "react";
import { zone } from "./zone.mjs";
export default function OpenMap({ rows, selected, pick, colors, place }) {
  const ref = useRef(),
    [ready, set] = useState();
  useEffect(() => {
    let map,
      disposed = false;
    import("leaflet").then(({ default: L }) => {
      if (disposed) return;
      map = L.map(ref.current).setView([-6.82, 39.27], 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      set({ map, L });
    });
    return () => {
      disposed = true;
      map?.remove();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const { map, L } = ready,
      group = L.layerGroup().addTo(map);
    const click = (e) => place(e.latlng.lat, e.latlng.lng);
    map.on("click", click);
    for (const d of rows) {
      const center = [d.lat0, d.lng0],
        point = d.seen ? [d.lat, d.lng] : center;
      L.circle(center, {
        radius: d.radius,
        interactive: false,
        color: "#087765",
        weight: 1,
        fillOpacity: 0.08,
      }).addTo(group);
      if (d.seen && selected === d.id)
        L.circle(point, {
          radius: d.accuracy,
          interactive: false,
          weight: 1,
        }).addTo(group);
      const title = document.createElement("span");
      title.textContent = d.label + " · " + zone(d);
      L.circleMarker(point, {
        radius: selected === d.id ? 12 : 8,
        color: colors[zone(d)] || "#59697c",
        fillOpacity: d.seen ? 1 : 0,
        bubblingMouseEvents: false,
      })
        .addTo(group)
        .bindTooltip(title)
        .on("click", () => pick(d.id));
    }
    return () => {
      map.off("click", click);
      group.remove();
    };
  }, [ready, rows, selected, place, pick, colors]);
  const d = rows.find((x) => x.id === selected);
  useEffect(() => {
    if (ready && d)
      ready.map.setView(d.seen ? [d.lat, d.lng] : [d.lat0, d.lng0], 16);
  }, [ready, selected, d?.lat, d?.lng, d?.lat0, d?.lng0]);
  return <div ref={ref} className="map" />;
}
