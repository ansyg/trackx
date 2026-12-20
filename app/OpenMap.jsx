import { useRef, useEffect, useState } from "react";
import { zone, livePoint, reportedPoint, mapPoints, distanceText } from "./zone.mjs";
export default function OpenMap({ rows, selected, pick, colors, place, view, mine }) {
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
      new ResizeObserver(() => map.invalidateSize()).observe(ref.current);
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
        fix = reportedPoint(d);
      L.circle(center, {
        radius: d.radius,
        interactive: false,
        color: "#087765",
        weight: 1,
        fillOpacity: 0.08,
      }).addTo(group);
      const label = document.createElement("span");
      label.textContent = d.label + " · Registered location";
      const icon = L.divIcon({className:"saved-pin",iconSize:[24,32],iconAnchor:[12,32]});
      L.marker(center,{icon, title:label.textContent, bubblingMouseEvents:false})
        .addTo(group).bindTooltip(label).on("click",()=>pick(d.id));
      if (!fix) continue;
      const point = [fix.lat, fix.lng];
      if (selected === d.id || rows.length === 1)
        L.polyline([center,point],{color:livePoint(d) ? "#3055bd" : "#687581",weight:2,interactive:false}).addTo(group);
      if (livePoint(d) && selected === d.id)
        L.circle(point, {
          radius: d.accuracy,
          interactive: false,
          weight: 1,
        }).addTo(group);
      const title = document.createElement("span");
      title.textContent = d.label + (livePoint(d) ? " · Current" : " · Last known") + " · " + distanceText(d);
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
  useEffect(() => {
    if (!ready || !mine) return;
    const {map,L} = ready, center = [mine.lat,mine.lng];
    const ring = L.circle(center,{radius:mine.accuracy,color:"#7c3aed",weight:1,fillOpacity:.12,interactive:false}).addTo(map);
    const dot = L.circleMarker(center,{className:"my-marker",radius:10,color:"white",fillColor:"#7c3aed",fillOpacity:1,bubblingMouseEvents:false})
      .bindTooltip("My location").addTo(map);
    return () => {ring.remove();dot.remove()};
  },[ready,mine]);
  const boundsKey = JSON.stringify(mapPoints(rows, selected, view.mode, mine));
  useEffect(() => {
    if (!ready) return;
    const points = JSON.parse(boundsKey).map(p => [p.lat,p.lng]);
    if (points.length) ready.map.fitBounds(points,{padding:[60,60],maxZoom:16,animate:false});
    else ready.map.setView([-6.3,35],6);
  }, [ready, selected, boundsKey, view]);
  return <>
    <div ref={ref} className="map" />
    {unavailable && <div role="status" className="tile-warning">Map tiles unavailable. Check your connection.</div>}
  </>;
}
