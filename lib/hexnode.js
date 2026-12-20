// Hexnode MDM connector (API v1). Read-only: lists enrolled devices, reads each phone's IMEI and its latest reported location.
// Config (server env): HEXNODE_PORTAL = your portal name (the part before .hexnodemdm.com), HEXNODE_API_KEY = key from Admin > API.
// Optional: HEXNODE_DOMAIN (default hexnodemdm.com; e.g. hexnodemdm.eu for the EU cloud).
const PORTAL = (process.env.HEXNODE_PORTAL || "").trim().toLowerCase();
const DOMAIN = (process.env.HEXNODE_DOMAIN || "hexnodemdm.com").trim().toLowerCase();
const KEY = (process.env.HEXNODE_API_KEY || "").trim();
const SAFE = /^[a-z0-9-]+$/.test(PORTAL) && /^(hexnodemdm\.[a-z]{2,6}|uem\.hexnode\.com)$/.test(DOMAIN);

export const hexnodeConfigured = () => Boolean(KEY && PORTAL && SAFE);

async function get(path, query = "") {
  const res = await fetch(`https://${PORTAL}.${DOMAIN}/api/v1${path}${query}`, {
    headers: { Authorization: KEY, Accept: "application/json" },
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) throw new Error("Hexnode rejected the API key");
  if (!res.ok) throw new Error("Hexnode returned " + res.status);
  return res.json();
}

const digits = (v) => String(v ?? "").replace(/\D/g, "");

// Newest fix. The docs do not state the order, so pick by reported_time instead of assuming.
export function newestFix(rows = []) {
  let best = null;
  for (const r of rows) {
    const lat = Number(r.latitude), lng = Number(r.longitude), t = Date.parse(r.reported_time);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(t)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    if (!best || t > best.time) best = { lat, lng, time: t };
  }
  return best;
}

async function pool(items, size, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const n = i++; out[n] = await fn(items[n]); }
  }));
  return out;
}

// Returns [{ id, name, serial, imeis:[digits], fix:{lat,lng,time}|null }] for up to `max` enrolled devices.
export async function readHexnode(max = 200) {
  const found = [];
  for (let page = 1; found.length < max && page <= 10; page++) {
    const r = await get("/devices/", `?per_page=100&page=${page}`);
    found.push(...(r.results || []));
    if (!r.next) break;
  }
  return pool(found.slice(0, max), 5, async (d) => {
    try {
      const x = await get(`/devices/${d.id}/`);
      const imeis = [x.device?.imei_1, x.device?.imei_2, x.network?.imei_1, x.network?.imei_2]
        .map(digits).filter((v) => v.length === 15);
      let fix = null;
      if (imeis.length) {
        const loc = await get(`/devices/${d.id}/locations/`, "?page=1&per_page=20");
        fix = newestFix(loc.results);
        if (!fix && x.latitude != null && x.longitude != null)
          fix = newestFix([{ latitude: x.latitude, longitude: x.longitude, reported_time: x.last_location_time || x.lastreported }]);
      }
      return { id: d.id, name: x.device?.device_name || d.device_name, serial: x.device?.serial_number, imeis: [...new Set(imeis)], fix };
    } catch { return { id: d.id, name: d.device_name, imeis: [], fix: null, failed: true }; }
  });
}
