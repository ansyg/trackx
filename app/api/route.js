import postgres from "postgres";
import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { parsePhoneNumberFromString } from "libphonenumber-js";
const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const token = () => randomBytes(32).toString("hex");
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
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
let sql, initialized;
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
    if (typeof key !== "string" || !key) return fail("Access denied", 403);
    const device = ["pair", "report", "stop"].includes(action);
    if (
      !device &&
      !timingSafeEqual(Buffer.from(hash(key)), Buffer.from(hash(admin)))
    )
      return fail("Access denied", 403);
    sql ??= postgres(url, {
      max: 2,
      prepare: false,
      idle_timeout: 15,
    });
    if (!device && !initialized) {
      initialized = sql`create table if not exists fleet_devices(
 id uuid primary key, label text not null, phone text not null, wa text not null,
 lat0 float8 not null, lng0 float8 not null, radius int not null,
 secret text unique not null, paired boolean default false, expires timestamptz,
 lat float8, lng float8, accuracy float8, seen timestamptz,
 unique(wa,label)
);
`
        .execute()
        .catch((e) => {
          initialized = null;
          throw e;
        });
    }
    if (initialized) await initialized;
    if (action === "renew") {
      const invite = token();
      const rows =
        await sql`update fleet_devices set secret=${hash(invite)}, paired=false, expires=now()+interval '15 minutes',lat=null,lng=null,accuracy=null,seen=null where id=${id} returning id`;
      return rows.length ? reply({ invite }) : fail("Device missing");
    }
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
        return rows.length ? reply({}) : fail("Device missing");
      }
      const invite = token();
      await sql`insert into fleet_devices(id,label,phone,wa,lat0,lng0,radius,secret,expires) values(${randomUUID()},${label.trim()},${p},${w},${lat},${lng},${radius},${hash(invite)},now()+interval '15 minutes')`;
      return reply({ invite });
    }
    if (action === "delete") {
      await sql`delete from fleet_devices where id=${id}`;
      return reply({});
    }
    const digest = hash(key);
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
