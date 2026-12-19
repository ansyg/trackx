import postgres from "postgres";
import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import { parsePhoneNumberFromString } from "libphonenumber-js";
const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const token = () => randomBytes(32).toString("hex");
const reply = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const same = (a, b) => {
  const x = Buffer.from(hash(a)), y = Buffer.from(hash(b));
  return timingSafeEqual(x, y);
};
const session = (admin) => createHmac("sha256", admin).update("trackx-session").digest("hex");
const cookieOf = (req, name) =>
  (req.headers.get("cookie") || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];
const COOKIE = "tx";
const setCookie = (v, age) =>
  `${COOKIE}=${v}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const fail = (error, status = 400) => reply({ error }, status);
const valid = (a, b) =>
  Number.isFinite(a) &&
  Number.isFinite(b) &&
  Math.abs(a) <= 90 &&
  Math.abs(b) <= 180;
function phone(s) {
  const n = parsePhoneNumberFromString(String(s), { extract: false });
  return String(s).startsWith("+") && n?.isPossible() && !n.ext
    ? n.number
    : null;
}
const RETENTION_HOURS = Number(process.env.FIX_RETENTION_HOURS) || 24;
const LIMITS = { admin: [120, 60], device: [30, 60], bad: [10, 60] };
const DDL = `create table if not exists fleet_devices(
 id uuid primary key, label text not null, phone text not null, wa text not null,
 lat0 float8 not null, lng0 float8 not null, radius int not null,
 secret text unique not null, paired boolean default false, expires timestamptz,
 lat float8, lng float8, accuracy float8, seen timestamptz,
 unique(wa,label)
);
create table if not exists fleet_audit(
 at timestamptz default now(), actor text not null, action text not null, target text
);
create table if not exists fleet_hits(
 bucket text not null, window_start bigint not null, n int not null default 0,
 primary key(bucket, window_start)
);`;
let sql, initialized;
function ensure() {
  initialized ??= sql.unsafe(DDL).execute().catch((e) => {
    initialized = null;
    throw e;
  });
  return initialized;
}
async function limited(bucket, kind) {
  const [max, secs] = LIMITS[kind];
  const win = Math.floor(Date.now() / 1000 / secs);
  const [r] = await sql`insert into fleet_hits(bucket,window_start,n) values(${bucket},${win},1)
    on conflict(bucket,window_start) do update set n=fleet_hits.n+1 returning n`;
  return r.n > max;
}
const audit = (action, target) =>
  sql`insert into fleet_audit(actor,action,target) values('manager',${action},${target ?? null})`;
// Retention: clear stale fixes and old rate-limit/audit rows.
async function purge() {
  await sql`update fleet_devices set lat=null,lng=null,accuracy=null,seen=null where seen < now() - make_interval(hours => ${RETENTION_HOURS})`;
  await sql`delete from fleet_hits where window_start < ${Math.floor(Date.now() / 1000 / 60) - 60}`;
  await sql`delete from fleet_audit where at < now() - interval '90 days'`;
}
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;

export async function POST(req) {
  try {
    const {
      action,
      key,
      label,
      number,
      whatsapp,
      lat,
      lng,
      radius,
      id,
      accuracy,
      time,
    } = await req.json();
    const admin = process.env.ADMIN_KEY;
    if (!url || !admin || admin.length < 32)
      return fail("Configure DATABASE_URL and ADMIN_KEY", 503);
    const device = ["pair", "report", "stop"].includes(action);
    const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
    sql ??= postgres(url, { max: 2, prepare: false, idle_timeout: 15 });
    await ensure();
    const viaCookie = (() => {
      const c = cookieOf(req, COOKIE);
      return !!c && same(c, session(admin));
    })();
    const isAdmin = viaCookie || (typeof key === "string" && !!key && same(key, admin));
    if (action === "session") return reply({ ok: isAdmin });
    if (action === "logout")
      return reply({}, 200, { "Set-Cookie": setCookie("", 0) });
    if (device && (typeof key !== "string" || !key)) return fail("Access denied", 403);
    if (!device && !isAdmin) {
      if (await limited("bad:" + hash(ip), "bad"))
        return fail("Too many attempts. Try again shortly.", 429);
      return fail("Access denied", 403);
    }
    if (await limited((device ? "dev:" + hash(key) : "adm:" + hash(ip)), device ? "device" : "admin"))
      return fail("Too many requests", 429);
    if (action === "login")
      return reply({}, 200, { "Set-Cookie": setCookie(session(admin), 60 * 60 * 24 * 30) });
    if (!device) await purge();
    if (action === "renew") {
      const invite = token();
      const rows =
        await sql`update fleet_devices set secret=${hash(invite)}, paired=false, expires=now()+interval '15 minutes',lat=null,lng=null,accuracy=null,seen=null where id=${id} returning id`;
      if (rows.length) await audit("renew", id);
      return rows.length ? reply({ invite }) : fail("Device missing");
    }
    if (action === "audit")
      return reply(await sql`select at,action,target from fleet_audit order by at desc limit 100`);
    if (action === "list")
      return reply(
        await sql`select id,label,phone,wa,lat0,lng0,radius,paired,lat,lng,accuracy,seen from fleet_devices order by label`,
      );
    if (action === "add" || action === "edit") {
      const p = phone(number),
        w = phone(whatsapp);
      if (
        !p ||
        !w ||
        !label?.trim() ||
        label.length > 60 ||
        !valid(lat, lng) ||
        !Number.isInteger(radius) ||
        radius < 10 ||
        radius > 500000
      )
        return fail("Check international numbers, label and zone");
      if (action === "edit") {
        const rows =
          await sql`update fleet_devices set label=${label.trim()}, phone=${p},wa=${w},lat0=${lat},lng0=${lng},radius=${radius} where id=${id} returning id`;
        if (rows.length) await audit("edit", id);
        return rows.length ? reply({}) : fail("Device missing");
      }
      const invite = token();
      await sql`insert into fleet_devices(id,label,phone,wa,lat0,lng0,radius,secret,expires) values(${randomUUID()},${label.trim()},${p},${w},${lat},${lng},${radius},${hash(invite)},now()+interval '15 minutes')`;
      await audit("add", label.trim());
      return reply({ invite });
    }
    if (action === "delete") {
      await sql`delete from fleet_devices where id=${id}`;
      await audit("delete", id);
      return reply({});
    }
    const digest = hash(String(key));
    if (action === "pair") {
      const credential = token();
      const rows =
        await sql`update fleet_devices set secret=${hash(credential)},paired=true,expires=null where secret=${digest} and not paired and expires>now() returning label`;
      return rows.length
        ? reply({ credential, label: rows[0].label })
        : fail("Expired or used invitation", 403);
    }
    if (action === "stop") {
      await sql`update fleet_devices set lat=null,lng=null,accuracy=null,seen=null where secret=${digest} and paired`;
      return reply({});
    }
    if (
      action === "report" &&
      valid(lat, lng) &&
      Number.isFinite(accuracy) &&
      accuracy >= 0 &&
      Number.isFinite(time) &&
      Math.abs(Date.now() - time) < 60000
    ) {
      const rows =
        await sql`update fleet_devices set lat=${lat},lng=${lng},accuracy=${accuracy},seen=now() where secret=${digest} and paired returning id`;
      return rows.length ? reply({}) : fail("Device revoked", 403);
    }
    return fail("Invalid request or old position");
  } catch (e) {
    return fail(
      e.code === "23505"
        ? "Device label already used for this account"
        : "Request failed. Check database and schema.",
      400,
    );
  }
}
