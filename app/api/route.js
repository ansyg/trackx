import { hexnodeConfigured, readHexnode } from "../../lib/hexnode.js";
import { fields, states, imei } from "../../lib/assets.mjs";
import postgres from "postgres";
import { trySendEmail, emailSettings } from "../../lib/mailer.js";
import { buildLinkEmail, buildTestEmail } from "../../lib/email.js";
import {
  randomUUID,
  randomBytes,
  createHash,
  createHmac,
  timingSafeEqual,
  scrypt,
} from "node:crypto";
import { promisify } from "node:util";
import { parsePhoneNumberFromString } from "libphonenumber-js";

const SECRET = process.env.AUTH_SECRET || "";
const DEFAULT_ADMIN = (process.env.DEFAULT_ADMIN_EMAIL || "").trim().toLowerCase();
// Device secrets keep a plain digest; session/reset tokens are keyed with AUTH_SECRET.
const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const mac = (s) => createHmac("sha256", SECRET).update(String(s)).digest("hex");
const token = () => randomBytes(32).toString("hex");
const reply = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
const fail = (error, status = 400) => reply({ error }, status);
const valid = (a, b) =>
  Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
function phone(s) {
  const n = parsePhoneNumberFromString(String(s), { extract: false });
  return String(s).startsWith("+") && n?.isPossible() && !n.ext ? n.number : null;
}

const scryptAsync = promisify(scrypt);
async function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await scryptAsync(pw, salt, 64)).toString("hex");
}
async function checkPassword(pw, stored) {
  const [salt, h] = String(stored || "x:").split(":");
  const got = await scryptAsync(String(pw), salt || "x", 64);
  const want = Buffer.from(h || "", "hex");
  return !!stored && want.length === got.length && timingSafeEqual(got, want);
}
const cookieOf = (req, name) =>
  (req.headers.get("cookie") || "").split(/;\s*/).map((c) => c.split("=")).find(([k]) => k === name)?.[1];
const COOKIE = "tx";
const DAYS = 30;
const setCookie = (v, age) =>
  `${COOKIE}=${v}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const emailOk = (e) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(e || "");
const passOk = (p) => typeof p === "string" && p.length >= 10 && p.length <= 200;

const RETENTION_HOURS = Number(process.env.FIX_RETENTION_HOURS) || 24;
const LIMITS = { admin: [120, 60], device: [30, 60], bad: [10, 60], mail: [3, 60] };
const DDL = `create table if not exists fleet_devices(
 id uuid primary key, label text not null, phone text not null, wa text not null,
 lat0 float8 not null, lng0 float8 not null, radius int not null,
 secret text unique not null, paired boolean default false, expires timestamptz,
 lat float8, lng float8, accuracy float8, seen timestamptz,
 unique(wa,label)
);
alter table fleet_devices add column if not exists active boolean not null default true;
create table if not exists fleet_audit(
 at timestamptz default now(), actor text not null, action text not null, target text
);
create table if not exists fleet_users(
 id uuid primary key, username text unique, pass text, created timestamptz default now()
);
alter table fleet_users add column if not exists email text unique;
alter table fleet_users add column if not exists name text;
alter table fleet_users add column if not exists active boolean not null default true;
alter table fleet_users alter column pass drop not null;
alter table fleet_users alter column username drop not null;
create table if not exists fleet_sessions(
 token text primary key, user_id uuid not null references fleet_users(id) on delete cascade, expires timestamptz not null
);
create table if not exists fleet_resets(
 token text primary key, user_id uuid not null references fleet_users(id) on delete cascade, expires timestamptz not null
);
create table if not exists fleet_hits(
 bucket text not null, window_start bigint not null, n int not null default 0,
 primary key(bucket, window_start)
);
alter table fleet_devices add column if not exists source text not null default 'device';
alter table fleet_devices add column if not exists asset jsonb not null default '{}'::jsonb;
create unique index if not exists fleet_asset_tag on fleet_devices(lower(asset->>'assetTag'))
 where coalesce(asset->>'assetTag','') <> '';
create table if not exists fleet_imei(
 device_id uuid not null references fleet_devices(id) on delete cascade,
 slot smallint not null check(slot in (1,2)),
 fingerprint text not null unique,
 suffix char(4) not null,
 primary key(device_id,slot)
);
`;
let sql, initialized;
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
function ensure() {
  initialized ??= (async () => {
    await sql.unsafe(DDL);
    // Default manager: no password until they use "Forgot password" to set one.
    if (DEFAULT_ADMIN) await sql`insert into fleet_users(id,email,name) values(${randomUUID()},${DEFAULT_ADMIN},'Default manager') on conflict(email) do nothing`;
  })().catch((e) => {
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
const audit = (action, target, by = "system") =>
  sql`insert into fleet_audit(actor,action,target) values(${by},${action},${target ?? null})`;
async function purge() {
  await sql`update fleet_devices set lat=null,lng=null,accuracy=null,seen=null where seen < now() - make_interval(hours => ${RETENTION_HOURS})`;
  await sql`delete from fleet_hits where window_start < ${Math.floor(Date.now() / 1000 / 60) - 60}`;
  await sql`delete from fleet_sessions where expires < now()`;
  await sql`delete from fleet_resets where expires < now()`;
  await sql`delete from fleet_audit where at < now() - interval '90 days'`;
}

// ---- mail (SMTP) ----
// Links in emails must never be built from the request's Host header (reset poisoning):
// in production they come only from configuration; the request origin is a local-dev fallback.
const appUrl = (req) => {
  const fixed =
    process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "");
  if (fixed) return fixed.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") throw new Error("APP_URL is not configured");
  return new URL(req.url).origin;
};

async function issueLink(req, user, kind) {
  const t = token();
  const hours = kind === "invite" ? 24 : 1;
  // Keep earlier links valid (people click an older email); cap how many stay open per person.
  await sql`delete from fleet_resets where user_id=${user.id} and token not in (select token from fleet_resets where user_id=${user.id} order by expires desc limit 4)`;
  await sql`insert into fleet_resets(token,user_id,expires) values(${mac(t)},${user.id},now()+make_interval(hours => ${hours}))`;
  const mail = buildLinkEmail({ kind, name: user.name, link: appUrl(req) + "/?reset=" + t });
  const r = await trySendEmail({ to: user.email, ...mail });
  if (r.error) console.error("[email] link not delivered:", r.error);
  return r;
}

export async function POST(req) {
  try {
    const body = await req.json();
    const {
      action, key, label, number, whatsapp, lat, lng, radius, id, accuracy, time,
      email, name, password, active,
    } = body;
    if (!url || SECRET.length < 32)
      return fail("Server is not configured (DATABASE_URL, AUTH_SECRET)", 503);
    const device = ["pair", "report", "stop"].includes(action);
    const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
    sql ??= postgres(url, { max: 2, prepare: false, idle_timeout: 15 });
    await ensure();

    const startSession = async (userId) => {
      const t = token();
      await sql`insert into fleet_sessions(token,user_id,expires) values(${mac(t)},${userId},now()+make_interval(days => ${DAYS}))`;
      return { "Set-Cookie": setCookie(t, 60 * 60 * 24 * DAYS) };
    };
    const c = cookieOf(req, COOKIE);
    const me = c
      ? (await sql`select u.id,u.email,u.name from fleet_sessions s join fleet_users u on u.id=s.user_id where s.token=${mac(c)} and s.expires>now() and u.active`)[0]
      : null;
    const gate = async (kind, who = ip) =>
      (await limited(kind + ":" + hash(who), kind === "mail" ? "mail" : "bad"))
        ? fail("Too many attempts. Try again in a minute.", 429)
        : null;

    // ---- public auth actions ----
    if (action === "session") return reply({ ok: !!me, user: me ? { email: me.email, name: me.name } : null });
    if (action === "logout") {
      if (c) await sql`delete from fleet_sessions where token=${mac(c)}`;
      return reply({}, 200, { "Set-Cookie": setCookie("", 0) });
    }
    if (action === "signin") {
      const blocked = await gate("bad");
      if (blocked) return blocked;
      const [u] = await sql`select id,pass,active from fleet_users where email=${String(email || "").trim().toLowerCase()}`;
      const ok = await checkPassword(password, u?.pass);
      if (!u || !ok) return fail("Wrong email or password", 403);
      if (!u.active) return fail("This account is deactivated. Contact your administrator.", 403);
      return reply({}, 200, await startSession(u.id));
    }
    if (action === "forgot") {
      const blocked = (await gate("mail")) || (await gate("mail", String(email || "").toLowerCase()));
      if (blocked) return blocked;
      const [u] = await sql`select id,email,name,pass from fleet_users where email=${String(email || "").trim().toLowerCase()} and active`;
      if (u) {
        await issueLink(req, u, u.pass ? "reset" : "invite");
      }
      return reply({ ok: true }); // same answer whether or not the account exists
    }
    if (action === "reset") {
      const blocked = await gate("bad");
      if (blocked) return blocked;
      if (!passOk(password)) return fail("Password must be at least 10 characters");
      const [r] = await sql`delete from fleet_resets where token=${mac(String(key || ""))} and expires>now() returning user_id`;
      if (!r) return fail("This link is invalid or has expired. Request a new one.", 403);
      const [u] = await sql`update fleet_users set pass=${await hashPassword(password)} where id=${r.user_id} and active returning id,email`;
      if (!u) return fail("This account is deactivated.", 403);
      await sql`delete from fleet_resets where user_id=${u.id}`;
      await sql`delete from fleet_sessions where user_id=${u.id}`;
      await audit("password-set", u.email, u.email);
      return reply({}, 200, await startSession(u.id));
    }

    // ---- device actions (device credential) ----
    if (device && (typeof key !== "string" || !key)) return fail("Access denied", 403);
    if (!device && !me) {
      const blocked = await gate("bad");
      if (blocked) return blocked;
      return fail("Please sign in", 403);
    }
    if (await limited(device ? "dev:" + hash(key) : "adm:" + me.id, device ? "device" : "admin"))
      return fail("Too many requests", 429);
    if (!device) await purge();
    const log = (a, t) => audit(a, t, me.email);

    // ---- manager actions ----
    if (action === "users")
      return reply(await sql`select id,email,name,active,(pass is not null) as has_password,created from fleet_users order by email`);
    if (action === "adduser") {
      const mail = String(email || "").trim().toLowerCase();
      if (!emailOk(mail)) return fail("Enter a valid email address");
      if (!String(name || "").trim()) return fail("Enter the person’s name");
      const [u] = await sql`insert into fleet_users(id,email,name) values(${randomUUID()},${mail},${String(name).trim().slice(0, 80)}) returning id,email,name`;
      await log("adduser", mail);
      const r = await issueLink(req, u, "invite");
      return reply({ sent: !!r.delivered, error: r.error });
    }
    if (action === "resend") {
      const [u] = await sql`select id,email,name from fleet_users where id=${id} and active`;
      if (!u) return fail("Account not found");
      const r = await issueLink(req, u, "invite");
      return reply({ sent: !!r.delivered, error: r.error });
    }
    if (action === "mailstatus") return reply(emailSettings());
    if (action === "mailtest") {
      const r = await trySendEmail({ to: me.email, ...buildTestEmail(me.name || me.email) });
      return reply({ sent: !!r.delivered, error: r.error, to: me.email });
    }
    if (action === "setuser") {
      if (me.id === id) return fail("You cannot deactivate your own account");
      const on = active === true;
      const rows = await sql`update fleet_users set active=${on} where id=${id} returning email`;
      if (!rows.length) return fail("Account not found");
      if (!on) await sql`delete from fleet_sessions where user_id=${id}`;
      await log(on ? "activate-user" : "deactivate-user", rows[0].email);
      return reply({});
    }
    if (action === "deluser") {
      if (me.id === id) return fail("You cannot remove your own account");
      const [u] = await sql`select email from fleet_users where id=${id}`;
      if (u?.email === DEFAULT_ADMIN) return fail("The default manager cannot be removed. Deactivate it instead.");
      await sql`delete from fleet_users where id=${id}`;
      await log("deluser", u?.email);
      return reply({});
    }
    if (action === "passwd") {
      if (!passOk(password)) return fail("Password must be at least 10 characters");
      await sql`update fleet_users set pass=${await hashPassword(password)} where id=${me.id}`;
      await sql`delete from fleet_sessions where user_id=${me.id} and token<>${mac(c)}`;
      await log("passwd", me.email);
      return reply({});
    }
    if (action === "renew") {
      const invite = token();
      const rows =
        await sql`update fleet_devices set secret=${hash(invite)}, paired=false, expires=now()+interval '15 minutes',lat=null,lng=null,accuracy=null,seen=null where id=${id} returning id`;
      if (rows.length) await log("renew", id);
      return rows.length ? reply({ invite }) : fail("Device missing");
    }
    if (action === "setdevice") {
      const on = active === true;
      const rows = await sql`update fleet_devices set active=${on}, lat=case when ${on} then lat else null end, lng=case when ${on} then lng else null end, accuracy=case when ${on} then accuracy else null end, seen=case when ${on} then seen else null end where id=${id} returning label`;
      if (!rows.length) return fail("Device missing");
      await log(on ? "activate-device" : "deactivate-device", rows[0].label);
      return reply({});
    }
    if (action === "audit")
      return reply(await sql`select at,actor,action,target from fleet_audit order by at desc limit 100`);
    const fingerprint = digits => mac("trackx-imei:" + digits);
    if (action === "lookup") {
      const digits = imei(body.imei);
      if (!digits) return fail("Enter a valid 15-digit IMEI");
      const [match] = await sql`select device_id from fleet_imei where fingerprint=${fingerprint(digits)}`;
      await log("imei lookup", match?.device_id || "no match");
      return reply({ id: match?.device_id || null });
    }
    if (action === "mdmstatus") return reply({ configured: hexnodeConfigured(), provider: "Hexnode" });
    if (action === "mdmsync") {
      if (!hexnodeConfigured()) return fail("Hexnode is not connected. Add HEXNODE_PORTAL and HEXNODE_API_KEY.");
      if (await limited("mdm:" + me.id, "mail")) return fail("Sync was just run. Try again in a minute.", 429);
      let phones;
      try { phones = await readHexnode(); } catch (e) { return fail(e.message, 502); }
      let matched = 0, updated = 0;
      for (const p of phones) {
        for (const d of p.imeis) {
          const [hit] = await sql`select device_id from fleet_imei where fingerprint=${fingerprint(d)}`;
          if (!hit) continue;
          matched++;
          if (p.fix) {
            const r = await sql`update fleet_devices set lat=${p.fix.lat},lng=${p.fix.lng},accuracy=0,seen=to_timestamp(${p.fix.time}::double precision/1000),source='mdm'
              where id=${hit.device_id} and active and (seen is null or seen < to_timestamp(${p.fix.time}::double precision/1000)) returning id`;
            updated += r.length;
          }
          break;
        }
      }
      await log("mdm-sync", `${phones.length} in Hexnode, ${matched} matched, ${updated} updated`);
      return reply({ total: phones.length, matched, updated, unmatched: phones.filter((p) => p.imeis.length).length - matched });
    }
    if (action === "list")
      return reply(
        await sql`select id,label,phone,wa,lat0,lng0,radius,paired,active,lat,lng,accuracy,seen,asset,source,
          (select suffix from fleet_imei where device_id=d.id and slot=1) as suffix1,
          (select suffix from fleet_imei where device_id=d.id and slot=2) as suffix2
          from fleet_devices d order by label`,
      );
    if (action === "add" || action === "edit") {
      const p = phone(number),
        w = phone(whatsapp);
      if (!p || !w || !label?.trim() || label.length > 60 || !valid(lat, lng) ||
        !Number.isInteger(radius) || radius < 10 || radius > 500000)
        return fail("Check international numbers, label and zone");
      const asset = {};
      for (const field of Object.keys(fields)) {
        if (!(field in body)) continue;
        if (typeof body[field] !== "string" || body[field].length > 100)
          return fail("Invalid " + fields[field]);
        asset[field] = body[field].trim();
      }
      if (body.recovery !== undefined) {
        if (!states.includes(body.recovery)) return fail("Invalid recovery status");
        asset.recovery = body.recovery;
      }
      const changes = [];
      for (const slot of [1,2]) {
        const input = body["imei" + slot];
        const clear = body["clear" + slot] === "on";
        if (!input && !clear) continue;
        if (clear && input) return fail("Choose remove or replace for IMEI " + slot);
        const digits = imei(input);
        if (!clear && !digits) return fail("Invalid IMEI " + slot + ". Check all 15 digits.");
        changes.push({ slot, digits });
      }
      const adding = action === "add";
      const deviceId = adding ? randomUUID() : id;
      const invite = adding ? token() : null;
      const saved = await sql.begin(async tx => {
        if (adding) {
          await tx`insert into fleet_devices(id,label,phone,wa,lat0,lng0,radius,secret,expires,asset)
            values(${deviceId},${label.trim()},${p},${w},${lat},${lng},${radius},${hash(invite)},now()+interval '15 minutes',${tx.json(asset)})`;
        } else {
          const rows = await tx`update fleet_devices set label=${label.trim()},phone=${p},wa=${w},lat0=${lat},lng0=${lng},radius=${radius},
            asset=asset || ${tx.json(asset)}::jsonb where id=${deviceId} returning id`;
          if (!rows.length) return false;
        }
        // Remove changed slots together so swapping IMEIs is atomic.
        for (const {slot} of changes)
          await tx`delete from fleet_imei where device_id=${deviceId} and slot=${slot}`;
        for (const {slot,digits} of changes) {
          if (digits) await tx`insert into fleet_imei(device_id,slot,fingerprint,suffix)
            values(${deviceId},${slot},${fingerprint(digits)},${digits.slice(-4)})`;
        }
        const event = [action, changes.length ? "IMEI updated" : "", asset.recovery].filter(Boolean).join(" · ");
        await tx`insert into fleet_audit(actor,action,target) values(${me.email},${event},${deviceId})`;
        return true;
      });
      return saved ? reply(adding ? { invite } : {}) : fail("Device missing");
    }
    if (action === "delete") {
      await sql`delete from fleet_devices where id=${id}`;
      await log("delete", id);
      return reply({});
    }

    // ---- device endpoints ----
    const digest = hash(String(key));
    if (action === "pair") {
      const credential = token();
      const rows =
        await sql`update fleet_devices set secret=${hash(credential)},paired=true,expires=null where secret=${digest} and not paired and active and expires>now() returning label`;
      return rows.length
        ? reply({ credential, label: rows[0].label })
        : fail("Expired, used or deactivated invitation", 403);
    }
    if (action === "stop") {
      await sql`update fleet_devices set lat=null,lng=null,accuracy=null,seen=null where secret=${digest} and paired`;
      return reply({});
    }
    if (
      action === "report" && valid(lat, lng) && Number.isFinite(accuracy) && accuracy >= 0 &&
      Number.isFinite(time) && Math.abs(Date.now() - time) < 60000
    ) {
      const rows =
        await sql`update fleet_devices set lat=${lat},lng=${lng},accuracy=${accuracy},seen=to_timestamp(${time}::double precision/1000),source='device'
          where secret=${digest} and paired and active
          and (seen is null or seen <= to_timestamp(${time}::double precision/1000)) returning id`;
      if (rows.length) return reply({});
      const [device] = await sql`select id from fleet_devices where secret=${digest} and paired and active`;
      return device ? fail("Older location ignored", 409) : fail("Device revoked", 403);
    }
    return fail("Invalid request or old position");
  } catch (e) {
    return fail(
      e.code === "23505"
        ? e.table_name === "fleet_imei" ? "IMEI already registered. Check both slots."
        : e.constraint_name === "fleet_asset_tag" ? "Asset number already registered"
        : e.table_name === "fleet_users"
          ? "That email already has an account"
          : "Device label already used for this account"
        : "Request failed. Check database and schema.",
      400,
    );
  }
}
