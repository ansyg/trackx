export function zone(d, now = Date.now()) {
  if (d.active === false) return "Inactive";
  if (!d.seen) return d.paired ? "Paused" : "Unpaired";
  if (now - Date.parse(d.seen) > 90000) return "Stale";
  const r = Math.PI / 180;
  const h =
    Math.sin(((d.lat - d.lat0) * r) / 2) ** 2 +
    Math.cos(d.lat * r) *
      Math.cos(d.lat0 * r) *
      Math.sin(((d.lng - d.lng0) * r) / 2) ** 2;
  const distance = 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
  return distance + d.accuracy <= d.radius
    ? "Inside"
    : distance - d.accuracy > d.radius
      ? "Outside"
      : "Uncertain";
}
