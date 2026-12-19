"use client";
import { useState, useEffect, useRef } from "react";
import OpenMap from "./OpenMap";
import Script from "next/script";
import { zone } from "./zone.mjs";
async function api(action, key, data = {}) {
  const r = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...data, key, action }),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
function Reporter() {
  const [msg, set] = useState("Location sharing is off"),
    [on, toggle] = useState(false);
  const running = useRef(false);
  async function start() {
    if (running.current) return;
    const session = Symbol();
    running.current = session;
    try {
      if (location.hash) {
        const result = await api("pair", location.hash.slice(1));
        localStorage.device = result.credential;
        history.replaceState(null, "", "/?device");
      }
      if (!localStorage.device) throw Error("Request a new invitation");
      toggle(true);
      set("Waiting for location permission…");
      while (running.current === session) {
        try {
          const pos = await new Promise((ok, no) =>
            navigator.geolocation.getCurrentPosition(ok, no, {
              enableHighAccuracy: true,
              timeout: 15000,
              maximumAge: 0,
            }),
          );
          if (running.current !== session) break;
          const { latitude: lat, longitude: lng, accuracy } = pos.coords;
          await api("report", localStorage.device, {
            lat,
            lng,
            accuracy,
            time: pos.timestamp,
          });
          if (!running.current) {
            await api("stop", localStorage.device);
            break;
          }
          set(
            "Shared at " +
              new Date().toLocaleTimeString() +
              " · ±" +
              Math.round(accuracy) +
              " m",
          );
        } catch (e) {
          if (running.current === session) {
            if (e.code === 1 || e.message === "Device revoked") {
              running.current = false;
              toggle(false);
              set(e.message);
              break;
            }
            set(e.message + " · retrying");
          }
        }
        await new Promise((r) => setTimeout(r, 20000));
      }
    } catch (e) {
      running.current = false;
      toggle(false);
      set(e.message);
    }
  }
  async function stop() {
    running.current = false;
    set("Sharing stopped");
    try {
      await api("stop", localStorage.device);
    } catch {
      set("Stopped locally. Last position may remain visible.");
    }
    toggle(false);
  }
  return (
    <div className="center">
      <article className="card device">
        <div className={"pulse" + (on ? " live" : "")}>
          <Icon d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z" />
        </div>
        <span className="eyebrow">BillSoft · Device</span>
        <h1>{on ? "Sharing your location" : "Share this location?"}</h1>
        <p className="lead">
          Your company manager can see this device’s latest coordinates,
          accuracy and time. The latest fix stays until replaced, cleared by
          Stop, or removed by the manager. Keep this page open during your
          shift.
        </p>
        <div className={"status" + (on ? " on" : "")} role="status">
          {msg}
        </div>
        <button className={on ? "btn ghost" : "btn"} onClick={on ? stop : start}>
          {on ? "Stop sharing" : "Allow and start sharing"}
        </button>
      </article>
    </div>
  );
}
const colors = { Inside: "#00866c", Outside: "#c63721", Uncertain: "#bb7500" };
const tone = { Inside: "ok", Outside: "bad", Uncertain: "warn" };
const STATUSES = ["All", "Inside", "Outside", "Uncertain", "Stale", "Paused", "Unpaired"];
function ago(t) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  return Math.floor(s / 86400) + " d ago";
}
function Icon({ d, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const I = {
  pin: "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z",
  plus: "M12 5v14M5 12h14",
  search: "m21 21-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z",
  out: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  ext: "M14 3h7v7M10 14 21 3M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  target: "M12 22v-4M12 6V2M2 12h4M18 12h4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z",
  chat: "M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.6-5.4A8.4 8.4 0 1 1 21 11.5Z",
  close: "M18 6 6 18M6 6l12 12",
  team: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
};
function Atlas({ rows, selected, pick, place }) {
  const ref = useRef(),
    [map, init] = useState(null);
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
  useEffect(() => {
    if (!map) return;
    const objects = [];
    for (const d of rows) {
      const center = { lat: d.lat0, lng: d.lng0 },
        color = colors[zone(d)] || "#667589";
      objects.push(
        new google.maps.Circle({
          map,
          center,
          radius: d.radius,
          strokeColor: "#13766b",
          strokeWeight: 1,
          fillOpacity: 0.08,
          clickable: false,
        }),
      );
      const position = d.seen ? { lat: d.lat, lng: d.lng } : center;
      const marker = new google.maps.Marker({
        map,
        position,
        title: d.label + (d.seen ? "" : " • zone only"),
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: selected === d.id ? 12 : 8,
          strokeWeight: 3,
          strokeColor: d.seen ? "white" : color,
          fillColor: color,
          fillOpacity: d.seen ? 1 : 0,
        },
      });
      marker.addListener("click", () => pick(d.id));
      objects.push(marker);
      if (d.seen && selected === d.id)
        objects.push(
          new google.maps.Circle({
            map,
            center: position,
            radius: d.accuracy,
            strokeWeight: 1,
            fillColor: color,
            fillOpacity: 0.15,
          }),
        );
    }
    return () => objects.forEach((o) => o.setMap(null));
  }, [map, rows, selected]);
  const d = rows.find((r) => r.id === selected);
  useEffect(() => {
    if (map && d) {
      map.panTo(
        d.seen ? { lat: d.lat, lng: d.lng } : { lat: d.lat0, lng: d.lng0 },
      );
      map.setZoom(16);
    }
  }, [map, selected, d?.lat, d?.lng]);
  useEffect(() => {
    if (!map) return;
    const sub = map.addListener("click", (e) =>
      place(e.latLng.lat(), e.latLng.lng()),
    );
    return () => sub.remove();
  }, [map, place]);
  if (!key) return <OpenMap {...{ rows, selected, pick, place, colors }} />;
  return (
    <>
      <Script
        src={"https://maps.googleapis.com/maps/api/js?key=" + key}
        onReady={() =>
          init(
            new google.maps.Map(ref.current, {
              center: { lat: -6.82, lng: 39.27 },
              zoom: 11,
              streetViewControl: false,
            }),
          )
        }
      />
      <div className="map" ref={ref} />
    </>
  );
}
export default function Home() {
  const [editing, edit] = useState(null),
    [filter, choose] = useState("All"),
    [copied, copy] = useState(false),
    [busy, setBusy] = useState(false),
    [reveal, setReveal] = useState(false),
    [toast, setToast] = useState(""),
    [inviteTo, setInviteTo] = useState(""),
    [me, setMe] = useState(""),
    [setup, setSetup] = useState(false),
    [team, setTeam] = useState(null),
    [users, setUsers] = useState([]);
  const form = useRef();
  function place(lat, lng) {
    if (!form.current) return;
    form.current.elements.lat.value = lat.toFixed(6);
    form.current.elements.lng.value = lng.toFixed(6);
  }
  function notify(m) {
    setToast(m);
    setTimeout(() => setToast(""), 2600);
  }
  const [device, mode] = useState(false),
    [key, login] = useState(""),
    [rows, save] = useState([]),
    [q, search] = useState(""),
    [error, warn] = useState(""),
    [add, show] = useState(false),
    [invite, link] = useState(""),
    [selected, pick] = useState("");
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    const dev = location.search === "?device";
    mode(dev);
    if (dev) return setChecking(false);
    api("session", "x")
      .then(async (r) => {
        setSetup(r.setup);
        if (r.ok) {
          setMe(r.user || "");
          save(await api("list", "x"));
          login("x");
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const timer = setInterval(
      () =>
        api("list", key)
          .then((r) => {
            if (alive) {
              save(r);
              warn("");
            }
          })
          .catch(() => {
            if (alive) warn("Refresh failed · showing cached positions");
          }),
      10000,
    );
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [key]);
  async function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    setBusy(true);
    try {
      if (!key) {
        await api(setup ? "setup" : "signin", setup ? f.setupkey : "x", {
          username: f.username,
          password: f.password,
        });
        const r = await api("session", "x");
        setMe(r.user || "");
        setSetup(false);
      }
      if (key) {
        const result = await api(editing ? "edit" : "add", key, {
          id: editing?.id,
          ...f,
          whatsapp: f.whatsapp || f.number,
          lat: +f.lat,
          lng: +f.lng,
          radius: +f.radius,
        });
        copy(false);
        if (result.invite) {
          link(location.origin + "/?device#" + result.invite);
          setInviteTo(f.whatsapp || f.number);
        } else notify("Changes saved");
        show(false);
        edit(null);
        search("");
        choose("All");
      }
      save(await api("list", "x"));
      login("x");
      warn("");
    } catch (e) {
      warn(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (device) return <Reporter />;
  if (checking) return <div className="center" />;
  if (!key)
    return (
      <div className="center">
        <article className="card login">
          <div className="logo"><Icon d={I.pin} size={22} /></div>
          <span className="eyebrow">BillSoft · Device Operations</span>
          <h1>TrackX</h1>
          <p className="lead">
            Manage company devices, check permitted areas and review the latest
            shared locations.
          </p>
          <form onSubmit={submit} className="stack">
            {setup && (
              <p className="hint">
                First run: create your manager account. You’ll need the setup key (ADMIN_KEY) once.
              </p>
            )}
            <label className="field">
              <span>Username</span>
              <input name="username" placeholder="e.g. anselm" autoComplete="username" autoCapitalize="none" autoFocus required />
            </label>
            <label className="field">
              <span>Password</span>
              <div className="withbtn">
                <input
                  type={reveal ? "text" : "password"}
                  name="password"
                  placeholder={setup ? "At least 10 characters" : "Your password"}
                  autoComplete={setup ? "new-password" : "current-password"}
                  required
                />
                <button type="button" className="iconbtn" aria-label={reveal ? "Hide password" : "Show password"} onClick={() => setReveal(!reveal)}>
                  <Icon d={I.eye} />
                </button>
              </div>
            </label>
            {setup && (
              <label className="field">
                <span>Setup key</span>
                <input type="password" name="setupkey" placeholder="ADMIN_KEY from your server settings" autoComplete="off" required />
              </label>
            )}
            {error && <div className="alert" role="alert">{error}</div>}
            <button className="btn" disabled={busy}>
              {busy ? "Please wait…" : setup ? "Create account" : "Sign in"}
            </button>
          </form>
        </article>
      </div>
    );
  const count = (v) => rows.filter((d) => v === "All" || zone(d) === v).length;
  const filtered = rows.filter(
    (d) =>
      (filter === "All" || filter === zone(d)) &&
      [d.label, d.phone, d.wa].some((s) =>
        s
          .toLowerCase()
          .replaceAll(" ", "")
          .includes(q.toLowerCase().replaceAll(" ", "")),
      ),
  );
  const scrollTop = () => {
    const el = document.querySelector(".body");
    if (el) el.scrollTop = 0;
  };
  const stats = [
    ["Devices", rows.length, "All", ""],
    ["Inside", count("Inside"), "Inside", "ok"],
    ["Outside", count("Outside"), "Outside", "bad"],
    ["Offline", count("Stale") + count("Paused") + count("Unpaired"), "All", "idle"],
  ];
  const waLink = (to) =>
    "https://wa.me/" +
    String(to).replace(/\D/g, "") +
    "?text=" +
    encodeURIComponent("Hello, please open this private link on your phone to share your work location: " + invite);
  return (
    <main>
      <aside>
        <header className="top">
          <div className="brand">
            <div className="logo sm"><Icon d={I.pin} size={18} /></div>
            <div>
              <h1>TrackX</h1>
              <span className="eyebrow">BillSoft · Device Operations</span>
            </div>
          </div>
          <div className="topactions">
          {me && <span className="me">{me}</span>}
          <button className="iconbtn" title="Team and password" aria-label="Team" onClick={async () => {
            if (team) return setTeam(null);
            setTeam(true);
            try { setUsers(await api("users", "x")); } catch (e) { warn(e.message); }
          }}>
            <Icon d={I.team} />
          </button>
          <button className="iconbtn" title="Sign out" aria-label="Sign out" onClick={() => api("logout", "x").finally(() => location.reload())}>
            <Icon d={I.out} />
          </button>
          </div>
        </header>
        <div className="body">
          {team && (
            <section className="panel">
              <div className="panelhead">
                <b>Team accounts</b>
                <button className="iconbtn sm" aria-label="Close" onClick={() => setTeam(null)}><Icon d={I.close} size={16} /></button>
              </div>
              <ul className="users">
                {users.map((u) => (
                  <li key={u.id}>
                    <span>{u.username}{u.username === me && <em> (you)</em>}</span>
                    {u.username !== me && (
                      <button className="iconbtn sm" aria-label={"Remove " + u.username} onClick={async () => {
                        if (!confirm("Remove " + u.username + "?")) return;
                        try { await api("deluser", "x", { id: u.id }); setUsers(await api("users", "x")); notify("Account removed"); } catch (e) { warn(e.message); }
                      }}><Icon d={I.trash} size={16} /></button>
                    )}
                  </li>
                ))}
              </ul>
              <form className="stack" onSubmit={async (e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.target));
                try { await api("adduser", "x", f); e.target.reset(); setUsers(await api("users", "x")); notify("Account added"); warn(""); } catch (er) { warn(er.message); }
              }}>
                <legend>Add a manager</legend>
                <div className="row2">
                  <input name="username" placeholder="username" autoCapitalize="none" required />
                  <input name="password" type="password" placeholder="password (10+)" autoComplete="new-password" required />
                </div>
                <button className="btn ghost">Add account</button>
              </form>
              <form className="stack" onSubmit={async (e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.target));
                try { await api("passwd", "x", f); e.target.reset(); notify("Password changed"); warn(""); } catch (er) { warn(er.message); }
              }}>
                <legend>Change my password</legend>
                <input name="password" type="password" placeholder="new password (10+)" autoComplete="new-password" required />
                <button className="btn ghost">Update password</button>
              </form>
            </section>
          )}
          <div className="stats">
            {stats.map(([name, n, f, t]) => (
              <button key={name} className={"stat " + t + (filter === f && f !== "All" ? " on" : "")} onClick={() => choose(f === filter ? "All" : f)}>
                <b>{n}</b>
                <span>{name}</span>
              </button>
            ))}
          </div>
          <button
            className="btn"
            onClick={() => {
              edit(null);
              show(!add);
              link("");
            }}
          >
            <Icon d={add ? I.close : I.plus} /> {add ? "Cancel" : "Register device"}
          </button>
          {error && <div className="alert" role="alert">{error}</div>}
          {invite && (
            <section className="panel invite">
              <div className="panelhead">
                <b>Pairing link ready</b>
                <button className="iconbtn sm" aria-label="Dismiss" onClick={() => link("")}><Icon d={I.close} size={16} /></button>
              </div>
              <p>Private and single-use · expires in 15 minutes. Send it only to the intended person.</p>
              <input readOnly value={invite} onFocus={(e) => e.target.select()} />
              <div className="row2">
                <button
                  className="btn"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(invite);
                      copy(true);
                      notify("Link copied");
                    } catch {
                      warn("Select and copy the link manually");
                    }
                  }}
                >
                  <Icon d={I.link} /> {copied ? "Copied" : "Copy link"}
                </button>
                {inviteTo && (
                  <a className="btn wa" target="_blank" rel="noreferrer" href={waLink(inviteTo)}>
                    <Icon d={I.chat} /> WhatsApp
                  </a>
                )}
              </div>
            </section>
          )}
          {add && (
            <form className="panel formpanel" ref={form} key={editing?.id || "new"} onSubmit={submit}>
              <div className="panelhead">
                <b>{editing ? "Edit device" : "New device"}</b>
              </div>
              <fieldset>
                <legend>Device</legend>
                <label className="field">
                  <span>Name</span>
                  <input name="label" required maxLength={60} placeholder="e.g. Nipher Hardware" defaultValue={editing?.label} />
                </label>
                <div className="row2">
                  <label className="field">
                    <span>Phone</span>
                    <input name="number" required placeholder="+255 7XX XXX XXX" defaultValue={editing?.phone} />
                  </label>
                  <label className="field">
                    <span>WhatsApp <i>(optional)</i></span>
                    <input name="whatsapp" placeholder="Same as phone" defaultValue={editing?.wa} />
                  </label>
                </div>
              </fieldset>
              <fieldset>
                <legend>Allowed zone</legend>
                <p className="hint">Click anywhere on the map to fill the centre, or use your current position.</p>
                <div className="row2">
                  <label className="field">
                    <span>Latitude</span>
                    <input name="lat" type="number" step="any" required placeholder="-6.8165" defaultValue={editing?.lat0} />
                  </label>
                  <label className="field">
                    <span>Longitude</span>
                    <input name="lng" type="number" step="any" required placeholder="39.2803" defaultValue={editing?.lng0} />
                  </label>
                </div>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    navigator.geolocation?.getCurrentPosition(
                      (p) => place(p.coords.latitude, p.coords.longitude),
                      () => warn("Location permission denied"),
                    )
                  }
                >
                  <Icon d={I.target} /> Use my current location
                </button>
                <label className="field">
                  <span>Radius <i>(metres, 10–500000)</i></span>
                  <input name="radius" type="number" step={1} required defaultValue={editing?.radius ?? 200} />
                </label>
              </fieldset>
              <button className="btn" disabled={busy}>
                {busy ? "Saving…" : editing ? "Save changes" : "Create pairing link"}
              </button>
            </form>
          )}
          <label className="search">
            <Icon d={I.search} />
            <input placeholder="Search name or number" value={q} onChange={(e) => search(e.target.value)} />
          </label>
          <div className="chips" role="tablist" aria-label="Filter by status">
            {STATUSES.map((v) => (
              <button key={v} className={"chip" + (filter === v ? " on" : "")} onClick={() => choose(v)}>
                {v} <em>{count(v)}</em>
              </button>
            ))}
          </div>
          {!filtered.length && (
            <div className="empty">
              <div className="logo"><Icon d={I.pin} size={22} /></div>
              <b>{rows.length ? "No matching devices" : "No devices yet"}</b>
              <p>{rows.length ? "Try a different search or filter." : "Register your first company device to start seeing it on the map."}</p>
            </div>
          )}
          <ul className="list">
            {filtered.map((d) => {
              const z = zone(d),
                open = selected === d.id;
              return (
                <li key={d.id} className={"card2" + (open ? " active" : "")}>
                  <button className="row" onClick={() => pick(open ? "" : d.id)} aria-expanded={open}>
                    <span className={"dot " + (tone[z] || "idle")} />
                    <span className="who">
                      <b>{d.label}</b>
                      <small>{d.seen ? "Updated " + ago(d.seen) : d.phone}</small>
                    </span>
                    <span className={"badge " + (tone[z] || "idle")}>{z}</span>
                  </button>
                  {open && (
                    <div className="detail">
                      <dl>
                        <div><dt>Phone</dt><dd>{d.phone}</dd></div>
                        <div><dt>WhatsApp</dt><dd>{d.wa}</dd></div>
                        <div><dt>Zone</dt><dd>{d.radius} m</dd></div>
                        {d.seen && <div><dt>Accuracy</dt><dd>±{Math.round(d.accuracy)} m</dd></div>}
                        {d.seen && <div className="wide"><dt>Last fix</dt><dd>{new Date(d.seen).toLocaleString()}<br />{d.lat.toFixed(5)}, {d.lng.toFixed(5)}</dd></div>}
                      </dl>
                      <div className="actions">
                        {d.seen && (
                          <a className="btn ghost sm" target="_blank" rel="noreferrer" href={"https://www.google.com/maps/search/?api=1&query=" + d.lat + "," + d.lng}>
                            <Icon d={I.ext} size={16} /> Google Maps
                          </a>
                        )}
                        <button
                          className="btn ghost sm"
                          onClick={() => {
                            edit(d);
                            show(true);
                            link("");
                            scrollTop();
                          }}
                        >
                          <Icon d={I.edit} size={16} /> Edit
                        </button>
                        <button
                          className="btn ghost sm"
                          onClick={async () => {
                            if (!confirm("Disconnect this device, clear its last position and issue a new link?")) return;
                            try {
                              const result = await api("renew", key, { id: d.id });
                              copy(false);
                              link(location.origin + "/?device#" + result.invite);
                              setInviteTo(d.wa);
                              show(false);
                              save(await api("list", key));
                              scrollTop();
                            } catch (e) {
                              warn(e.message);
                            }
                          }}
                        >
                          <Icon d={I.link} size={16} /> New link
                        </button>
                        <button
                          className="btn danger sm"
                          onClick={async () => {
                            if (confirm("Revoke this device and erase its record?"))
                              try {
                                await api("delete", key, { id: d.id });
                                pick("");
                                save(await api("list", key));
                                notify("Device removed");
                              } catch (e) {
                                warn(e.message);
                              }
                          }}
                        >
                          <Icon d={I.trash} size={16} /> Remove
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="legend">
            <span className="dot ok" /> Inside <span className="dot bad" /> Outside <span className="dot warn" /> Uncertain <span className="dot idle" /> No recent fix (90 s). Hollow pins show zones only.
          </p>
        </div>
      </aside>
      <Atlas place={place} rows={filtered} selected={selected} pick={pick} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
