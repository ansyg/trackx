import test from "node:test";
import assert from "node:assert/strict";
import { zone } from "./app/zone.mjs";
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
}))
  test(expected, () => assert.equal(zone({ ...d, ...change }), expected));
test("device lifecycle", { skip: !process.env.TEST_URL }, async () => {
  const admin = process.env.ADMIN_KEY;
  async function call(action, key, data = {}, status = 200) {
    const res = await fetch(process.env.TEST_URL + "/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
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

test("account login", { skip: !process.env.TEST_URL }, async () => {
  const post = (body, cookie) =>
    fetch(process.env.TEST_URL + "/api", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie && { cookie }) },
      body: JSON.stringify(body),
    });
  const name = "t" + Date.now();
  const pw = "correct-horse-battery";
  assert.equal((await post({ action: "adduser", key: process.env.ADMIN_KEY, username: name, password: pw })).status, 200);
  assert.equal((await post({ action: "signin", key: "x", username: name, password: "wrong-password-1" })).status, 403);
  const ok = await post({ action: "signin", key: "x", username: name, password: pw });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get("set-cookie").split(";")[0];
  const s = await (await post({ action: "session", key: "x" }, cookie)).json();
  assert.equal(s.user, name);
  assert.equal((await post({ action: "list", key: "x" }, cookie)).status, 200);
  await post({ action: "logout", key: "x" }, cookie);
  assert.equal((await post({ action: "list", key: "x" }, cookie)).status, 403);
  const id = (await (await post({ action: "users", key: process.env.ADMIN_KEY })).json()).find((u) => u.username === name).id;
  await post({ action: "deluser", key: process.env.ADMIN_KEY, id });
});
