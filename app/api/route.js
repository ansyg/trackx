import postgres from "postgres";
import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
  scrypt,
} from "node:crypto";
import { promisify } from "node:util";
import { parsePhoneNumberFromString } from "libphonenumber-js";
const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const token = () => randomBytes(32).toString("hex");
const reply = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const same = (a, b) => {
  const x = Buffer.from(hash(a)), y = Buffer.from(hash(b));
  return timingSafeEqual(x, y);
};
const scryptAsync = promisify(scrypt);
async function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await scryptAsync(pw, salt, 64)).toString("hex");
}
async function checkPassword(pw, stored) {
  const [salt, h] = String(stored || "x:").split(":");
  const got = await scryptAsync(String(pw), salt || "x", 64);
  const want = Buffer.from(h || "", "hex");
  return want.length === got.length && timingSafeEqual(got, want);
}
const cookieOf = (req, name) =>
  (req.headers.get("cookie") || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];
const COOKIE = "tx";
const DAYS = 30;
const setCookie = (v, age) =>
  `${COOKIE}=${v}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const userOk = (u) => /^[a-z0-9._-]{3,40}$/.test(u || "");
const passOk = (p) => typeof p === "string" && p.length >= 10 && p.length <= 200;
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
create table if not exists fleet_users(
 id uuid primary key, username text unique not null, pass text not null, created timestamptz default now()
);
create table if not exists fleet_sessions(
 token text primary key, user_id uuid not null references fleet_users(id) on delete cascade, expires timestamptz not null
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
const audit = (action, target, by = "key") =>
  sql`insert into fleet_audit(actor,action,target) values(${by},${action},${target ?? null})`;
// Retention: clear stale fixes and old rate-limit/audit rows.
async function purge() {
  await sql`update fleet_devices set lat=null,lng=null,accuracy=null,seen=null where seen < now() - make_interval(hours => ${RETENTION_HOURS})`;
  await sql`delete from fleet_hits where window_start < ${Math.floor(Date.now() / 1000 / 60) - 60}`;
  await sql`delete from fleet_sessions where expires < now()`;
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
      username,
      password,
    } = await req.json();
    const admin = process.env.ADMIN_KEY;
    if (!url || !admin || admin.length < 32)
      return fail("Configure DATABASE_URL and ADMIN_KEY", 503);
    const device = ["pair", "report", "stop"].includes(action);
    const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
    sql ??= postgres(url, { max: 2, prepare: false, idle_timeout: 15 });
    await ensure();
    const startSession = async (userId) => {
      const t = token();
      await sql`insert into fleet_sessions(token,user_id,expires) values(${hash(t)},${userId},now()+make_interval(days => ${DAYS}))`;
      return { "Set-Cookie": setCookie(t, 60 * 60 * 24 * DAYS) };
    };
    const c = cookieOf(req, COOKIE);
    const me = c
      ? (await sql`select u.id,u.username from fleet_sessions s join fleet_users u on u.id=s.user_id where s.token=${hash(c)} and s.expires>now()`)[0]
      : null;
    const keyOk = typeof key === "string" && !!key && same(key, admin);
    const isAdmin = !!me || keyOk;
    const who = me?.username || "key";
    const gate = async (kind) => {
      if (await limited(kind + ":" + hash(ip), "bad"))
        return fail("Too many attempts. Try again shortly.", 429);
    };
    if (action === "session") {
      const [{ n }] = await sql`select count(*)::int n from fleet_users`;
      return reply({ ok: isAdmin, user: me?.username || null, setup: n === 0 });
    }
    if (action === "logout") {
      if (c) await sql`delete from fleet_sessions where token=${hash(c)}`;
      return reply({}, 200, { "Set-Cookie": setCookie("", 0) });
    }
    if (action === "signin") {
      const blocked = await gate("bad");
      if (blocked) return blocked;
      const [u] = await sql`select id,pass from fleet_users where username=${String(username || "").toLowerCase()}`;
      const ok = await checkPassword(password, u?.pass);
      if (!u || !ok) return fail("Wrong username or password", 403);
      return reply({}, 200, await startSession(u.id));
    }
    if (action === "setup") {
      const blocked = await gate("bad");
      if (blocked) return blocked;
      if (!keyOk) return fail("Wrong setup key", 403);
      const name = String(username || "").toLowerCase();
      if (!userOk(name)) return fail("Username: 3–40 letters, numbers, . _ -");
      if (!passOk(password)) return fail("Password must be at least 10 characters");
      const [{ n }] = await sql`select count(*)::int n from fleet_users`;
      if (n) return fail("Setup already completed", 403);
      const [u] = await sql`insert into fleet_users(id,username,pass) values(${randomUUID()},${name},${await hashPassword(password)}) returning id`;
      await audit("setup", name, name);
      return reply({}, 200, await startSession(u.id));
    }
    if (device && (typeof key !== "string" || !key)) return fail("Access denied", 403);
    if (!device && !isAdmin) {
      const blocked = await gate("bad");
      if (blocked) return blocked;
      return fail("Access denied", 403);
    }
    if (await limited((device ? "dev:" + hash(key) : "adm:" + hash(ip)), device ? "device" : "admin"))
      return fail("Too many requests", 429);
    if (!device) await purge();
    const log = (a, t) => audit(a, t, who);
    if (action === "users")
      return reply(await sql`select id,username,created from fleet_users order by username`);
    if (action === "adduser") {
      const name = String(username || "").toLowerCase();
      if (!userOk(name)) return fail("Username: 3–40 letters, numbers, . _ -");
      if (!passOk(password)) return fail("Password must be at least 10 characters");
      await sql`insert into fleet_users(id,username,pass) values(${randomUUID()},${name},${await hashPassword(password)})`;
      await log("adduser", name);
      return reply({});
    }
    if (action === "deluser") {
      if (me?.id === id) return fail("You cannot remove your own account");
      await sql`delete from fleet_users where id=${id}`;
      await log("deluser", id);
      return reply({});
    }
    if (action === "passwd") {
      if (!me) return fail("Sign in with your account to change its password", 403);
      if (!passOk(password)) return fail("Password must be at least 10 characters");
      await sql`update fleet_users set pass=${await hashPassword(password)} where id=${me.id}`;
      await sql`delete from fleet_sessions where user_id=${me.id} and token<>${hash(c)}`;
      await log("passwd", me.username);
      return reply({});
    }
    if (action === "renew") {
      const invite = token();
      const rows =
        await sql`update fleet_devices set secret=${hash(invite)}, paired=false, expires=now()+interval '15 minutes',lat=null,lng=null,accuracy=null,seen=null where id=${id} returning id`;
      if (rows.length) await log("renew", id);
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
        if (rows.length) await log("edit", id);
        return rows.length ? reply({}) : fail("Device missing");
      }
      const invite = token();
      await sql`insert into fleet_devices(id,label,phone,wa,lat0,lng0,radius,secret,expires) values(${randomUUID()},${label.trim()},${p},${w},${lat},${lng},${radius},${hash(invite)},now()+interval '15 minutes')`;
      await log("add", label.trim());
      return reply({ invite });
    }
    if (action === "delete") {
      await sql`delete from fleet_devices where id=${id}`;
      await log("delete", id);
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
        ? e.table_name === "fleet_users"
          ? "That username is already taken"
          : "Device label already used for this account"
        : "Request failed. Check database and schema.",
      400,
    );
  }
}
