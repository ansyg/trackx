export function zone(d, now = Date.now()) {
  if (d.active === false) return "Inactive";
  if (!d.seen) return d.paired ? "Paused" : "Unpaired";
  if (!livePoint(d, now)) return "Stale";
  const distance = distanceFromZone(d);
  return distance + d.accuracy <= d.radius
    ? "Inside"
    : distance - d.accuracy > d.radius
      ? "Outside"
      : "Uncertain";
}

// Only a fresh observation may create a device pin. A zone is never a fix.
export function livePoint(d, now = Date.now()) {
  if (!d || d.active === false || !Number.isFinite(d.lat) || !Number.isFinite(d.lng)) return null;
  const age = now - Date.parse(d.seen);
  return age >= -60000 && age <= 90000 ? { lat: d.lat, lng: d.lng } : null;
}
export function focusPoint(rows, selected) {
  const row = rows.find(d => d.id === selected);
  if (row) return livePoint(row);
  const points = rows.map(d => livePoint(d)).filter(Boolean);
  return points.length === 1 ? points[0] : null;
}


export function reportedPoint(d) {
  return d?.seen && Number.isFinite(d.lat) && Number.isFinite(d.lng)
    ? { lat: d.lat, lng: d.lng } : null;
}

export function distanceFromZone(d) {
  if (!reportedPoint(d)) return null;
  const r = Math.PI / 180;
  const h =
    Math.sin(((d.lat - d.lat0) * r) / 2) ** 2 +
    Math.cos(d.lat * r) *
      Math.cos(d.lat0 * r) *
      Math.sin(((d.lng - d.lng0) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function distanceText(d) {
  const metres = distanceFromZone(d);
  if (metres === null) return "No report";
  return metres < 1000 ? Math.round(metres) + " m" : (metres/1000).toFixed(2) + " km";
}

export function mapPoints(rows, selected, mode, mine) {
  if (mode === "mine" && mine) return [{ lat: mine.lat, lng: mine.lng }];
  const row = rows.find(d => d.id === selected);
  return (row ? [row] : rows).flatMap(d => {
    const saved = { lat: d.lat0, lng: d.lng0 };
    const report = reportedPoint(d);
    if (!report || (row && mode === "saved")) return [saved];
    if (row && mode === "report") return [report];
    return [saved, report];
  });
}
