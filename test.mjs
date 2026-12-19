import test from "node:test";
import assert from "node:assert/strict";
import { zone, livePoint, focusPoint } from "./app/zone.mjs";
const d = {
  lat: 0,
  lng: 0,
  lat0: 0,
  lng0: 0,
  radius: 100,
  accuracy: 10,
  seen: new Date().toISOString(),
};
for (const [expected, change] of Object.entries({
  Inside: {},
  Outside: { lat: 0.01 },
  Uncertain: { accuracy: 101 },
  Stale: { seen: "2001-01-01" },
  Paused: { seen: null, paired: true },
  Unpaired: { seen: null },
  Inactive: { active: false },
}))
  test(expected, () => assert.equal(zone({ ...d, ...change }), expected));
test("device lifecycle", { skip: !(process.env.TEST_URL && process.env.TEST_COOKIE) }, async () => {
  const admin = "x"; // manager calls authenticate with the signed-in session cookie (TEST_COOKIE="tx=...")
  async function call(action, key, data = {}, status = 200) {
    const res = await fetch(process.env.TEST_URL + "/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: key === admin ? process.env.TEST_COOKIE : "" },
      body: JSON.stringify({ action, key, ...data }),
    });
    const body = await res.json();
    assert.equal(res.status, status, JSON.stringify(body));
    return body;
  }
  const label = crypto.randomUUID();
  const { invite } = await call("add", admin, {
    label,
    number: "+12025550101",
    whatsapp: "+12025550101",
    lat: 0,
    lng: 0,
    radius: 100,
  });
  const { credential } = await call("pair", invite);
  await call("pair", invite, {}, 403);
  await call("list", credential, {}, 403);
  const point = { lat: 0, lng: 0, accuracy: 2, time: Date.now() };
  await call("report", credential, point);
  const read = async () =>
    (await call("list", admin)).find((r) => r.label === label);
  const row = await read();
  assert.equal(zone(row), "Inside");
  const moved = { lat: -6.17, lng: 35.74, accuracy: 10, time: point.time + 1 };
  await call("report", credential, moved);
  await call("report", credential, point, 409);
  assert.deepEqual(livePoint(await read()), { lat: moved.lat, lng: moved.lng });
  await call("edit", admin, {
    id: row.id,
    label,
    number: row.phone,
    whatsapp: row.wa,
    lat: 1,
    lng: 0,
    radius: 100,
  });
  assert.equal(zone(await read()), "Outside");
  await call("stop", credential);
  assert.equal((await read()).lat, null);
  const next = await call("renew", admin, { id: row.id });
  await call("report", credential, point, 403);
  const replacement = await call("pair", next.invite);
  await call("report", replacement.credential, point);
  await call("delete", admin, { id: row.id });
  await call("report", replacement.credential, point, 403);
  await call("report", credential, point, 403);
});

test("Dar zone stays fixed while live position moves to Dodoma", () => {
  const dar = { ...d, id:"phone", lat:-6.82, lng:39.27, lat0:-6.82, lng0:39.27 };
  const dodoma = { ...dar, lat:-6.17, lng:35.74 };
  assert.equal(zone(dar), "Inside");
  assert.equal(zone(dodoma), "Outside");
  assert.deepEqual(focusPoint([dodoma], ""), { lat:-6.17, lng:35.74 });
  assert.deepEqual(focusPoint([dar,{...dodoma,id:"other"}],"other"),livePoint(dodoma));
  assert.equal(livePoint(dar, Date.parse(dar.seen)+90001), null);
  assert.equal(focusPoint([{...dar,seen:null}], "phone"), null);
  assert.equal(livePoint({...dar,active:false}), null);
});
