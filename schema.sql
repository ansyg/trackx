create table if not exists fleet_devices(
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
);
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
