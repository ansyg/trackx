import test from "node:test";
import assert from "node:assert/strict";
import { newestFix } from "./lib/hexnode.js";

test("newestFix picks the latest report whatever the order, and skips bad rows", () => {
  const fix = newestFix([
    { latitude: "-6.1", longitude: "39.1", reported_time: "2026-12-20T08:00:00Z" },
    { latitude: "-6.9", longitude: "39.2", reported_time: "2026-12-20T10:00:00Z" },
    { latitude: "999", longitude: "39.2", reported_time: "2026-12-20T12:00:00Z" },
    { latitude: "x", longitude: "39.2", reported_time: "2026-12-20T13:00:00Z" },
  ]);
  assert.equal(fix.lat, -6.9);
  assert.equal(newestFix([]), null);
});

test("reads IMEIs and the newest location from a Hexnode-shaped API", async () => {
  const http = await import("node:http");
  let seenKey = "";
  const srv = http.createServer((req, res) => {
    seenKey = req.headers.authorization;
    const u = req.url;
    const send = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    if (u.startsWith("/api/v1/devices/7/locations/")) return send({ results: [{ latitude: "-6.8", longitude: "39.2", reported_time: "2026-12-20T09:00:00Z" }] });
    if (u.startsWith("/api/v1/devices/7/")) return send({ id: 7, device: { device_name: "Phone", serial_number: "S1", imei_1: "490154203237518", imei_2: null }, network: {} });
    send({ count: 1, next: null, results: [{ id: 7, device_name: "Phone" }] });
  });
  await new Promise((r) => srv.listen(0, r));
  const { port } = srv.address();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, opt) => realFetch(String(url).replace(/^https:\/\/[^/]+/, `http://127.0.0.1:${port}`), opt);
  process.env.HEXNODE_PORTAL = "acme"; process.env.HEXNODE_API_KEY = "k-123";
  const mod = await import("./lib/hexnode.js?fresh");
  try {
    assert.ok(mod.hexnodeConfigured());
    const [p] = await mod.readHexnode();
    assert.deepEqual(p.imeis, ["490154203237518"]);
    assert.equal(p.fix.lat, -6.8);
    assert.equal(seenKey, "k-123");
  } finally { globalThis.fetch = realFetch; srv.close(); }
});

test("an unsafe portal name is never used to build a URL", async () => {
  process.env.HEXNODE_PORTAL = "evil.com/x"; process.env.HEXNODE_API_KEY = "k";
  const mod = await import("./lib/hexnode.js?unsafe");
  assert.equal(mod.hexnodeConfigured(), false);
});
