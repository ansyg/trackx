import { useRef, useEffect, useState } from "react";
import { zone, livePoint, focusPoint } from "./zone.mjs";
export default function OpenMap({ rows, selected, pick, colors, place }) {
  const ref = useRef(),
    [ready, set] = useState(),
    [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let map,
      disposed = false;
    import("leaflet").then(({ default: L }) => {
      if (disposed) return;
      map = L.map(ref.current).setView([-6.3, 35], 6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).on("tileerror", () => { if (!disposed) setUnavailable(true); })
        .on("tileload", () => { if (!disposed) setUnavailable(false); })
        .addTo(map);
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
        fix = livePoint(d);
      L.circle(center, {
        radius: d.radius,
        interactive: false,
        color: "#087765",
        weight: 1,
        fillOpacity: 0.08,
      }).addTo(group);
      if (!fix) continue;
      const point = [fix.lat, fix.lng];
      if (selected === d.id)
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
        fillOpacity: 1,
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
  const focus = focusPoint(rows, selected);
  useEffect(() => {
    if (!ready) return;
    if (focus) ready.map.setView([focus.lat, focus.lng], 16);
    else ready.map.setView([-6.3, 35], 6);
  }, [ready, selected, focus?.lat, focus?.lng]);
  return <>
    <div ref={ref} className="map" />
    {unavailable && <div role="status" className="tile-warning">Map tiles unavailable. Check your connection.</div>}
  </>;
}
