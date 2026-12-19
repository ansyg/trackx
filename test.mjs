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

import { imei } from "./lib/assets.mjs";
const one = "490154203237518", two = "356938035643809";
test("IMEI format, checksum and separators", () => {
  assert.equal(imei("49015420-323751-8"),one);
  for (const invalid of ["", one.slice(1), one+"0", one.slice(0,-1)+"9","0".repeat(15),"x"+two])
    assert.equal(imei(invalid),null);
});
test("dual SIM inventory, masking, search, rollback and release", {skip: !(process.env.TEST_URL && process.env.TEST_COOKIE)}, async () => {
  async function run(action,data={},status=200,auth=true) {
    const r=await fetch(process.env.TEST_URL+"/api",{method:"POST",headers:{"Content-Type":"application/json",cookie:auth?process.env.TEST_COOKIE:""},body:JSON.stringify({action,...data})});
    const result=await r.json();
    assert.equal(r.status,status,JSON.stringify(result));
    return result;
  }
  const asset={label:crypto.randomUUID(),number:"+12025550102",whatsapp:"+12025550102",lat:0,lng:0,radius:200,assetTag:crypto.randomUUID(),branch:"Dodoma",imei1:one,imei2:two};
  await run("lookup",{imei:one},403,false);
  await run("add",{...asset,imei1:"123"},400);
  await run("add",{...asset,imei2:one},400);
  await run("add",asset);
  const id=(await run("lookup",{imei:two})).id;
  assert.ok(id);
  const read=async()=> (await run("list")).find(d=>d.id===id);
  try {
    const row=await read();
    assert.equal(row.suffix1,one.slice(-4));
    assert.equal(row.suffix2,two.slice(-4));
    assert.equal(row.asset.branch,"Dodoma");
    assert.ok(!JSON.stringify(row).includes(one));
    const dup={...asset,label:crypto.randomUUID(),imei1:"",imei2:""};
    assert.match((await run("add",dup,400)).error,/Asset number/);
    await run("add",{...dup,assetTag:"",imei2:one},400);
    const edit={...asset,id,imei1:"",imei2:"",recovery:"Lost"};
    await run("edit",edit);
    assert.equal((await read()).asset.recovery,"Lost");
    await run("edit",{...edit,branch:"Arusha",imei1:two},400);
    assert.equal((await read()).asset.branch,"Dodoma");
    assert.equal((await run("lookup",{imei:one})).id,id);
    await run("edit",{...edit,imei1:two,imei2:one});
    assert.equal((await read()).suffix2,one.slice(-4));
    await run("edit",{...edit,clear2:"on",recovery:"Recovered"});
    assert.equal((await run("lookup",{imei:one})).id,null);
    assert.equal((await read()).asset.recovery,"Recovered");
  } finally { await run("delete",{id}); }
  assert.equal((await run("lookup",{imei:two})).id,null);
});

import { distanceText, mapPoints, reportedPoint } from "./app/zone.mjs";
test("registered pin, live comparison and last known report remain distinct", () => {
  const row = {...d,id:"trip",lat0:-6.82,lng0:39.27,lat:-6.17,lng:35.74};
  const saved = {lat:row.lat0,lng:row.lng0};
  const report = {lat:row.lat,lng:row.lng};
  assert.deepEqual(mapPoints([row],"trip","both"),[saved,report]);
  assert.deepEqual(mapPoints([row],"trip","report"),[report]);
  assert.deepEqual(mapPoints([row],"trip","saved"),[saved]);
  assert.match(distanceText(row),/^39[0-9]\.\d{2} km$/);
  assert.equal(distanceText(d),"0 m");
  row.seen = "2001-01-01";
  assert.equal(livePoint(row),null);
  assert.deepEqual(reportedPoint(row),report);
  assert.deepEqual(mapPoints([row],"trip","both"),[saved,report]);
  row.seen = null;
  assert.deepEqual(mapPoints([row],"trip","both"),[saved]);
  assert.equal(distanceText(row),"No report");
});

test("manager preview never replaces the registered or reporting device", () => {
  const row = {...d,id:"a",lat0:-6.82,lng0:39.27,lat:-6.17,lng:35.74};
  const mine={lat:-3.37,lng:36.68,accuracy:8};
  assert.deepEqual(mapPoints([row],"a","mine",mine),[{lat:-3.37,lng:36.68}]);
  assert.deepEqual(mapPoints([row],"a","both",mine),[{lat:-6.82,lng:39.27},{lat:-6.17,lng:35.74}]);
  assert.deepEqual(mapPoints([row],"a","mine",null),mapPoints([row],"a","both"));
});
