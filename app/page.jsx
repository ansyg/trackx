"use client";
import { useState, useEffect, useRef } from "react";
import { fields, states, imei } from "../lib/assets.mjs";
import OpenMap from "./OpenMap";
import Script from "next/script";
import { zone, livePoint, reportedPoint, mapPoints, distanceText, distanceFromZone } from "./zone.mjs";
function locate() {
  if (!window.isSecureContext) return Promise.reject(new Error("Open BillSoft over HTTPS to use location."));
  if (!navigator.geolocation) return Promise.reject(new Error("Open this page in a browser with location support."));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, e => {
      const message = {
        1: "Location blocked. Allow location for this site in browser settings and enable location services on the device.",
        2: "Position unavailable. Check location services and try again near a window or outdoors.",
        3: "Location timed out. Check your signal and try again."
      }[e.code] || "Location unavailable. Try again.";
      reject(Object.assign(new Error(message), {code:e.code}));
    }, {enableHighAccuracy:true, timeout:20000, maximumAge:0});
  });
}

async function api(action, key, data = {}, timeout = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await request(action, key, data, controller.signal);
  } catch (e) {
    if (e.name === "AbortError") throw Error("Server timed out. Check your connection.");
    throw e;
  } finally { clearTimeout(timer); }
}
async function request(action, key, data, signal) {
  const r = await fetch("/api", {
    method: "POST", signal,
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
  const [confirmed, confirmReport] = useState(false);
  const running = useRef(false);
  const wake = useRef(null);
  const screen = useRef(null);
  async function keepScreenOn() {
    try {
      if (navigator.wakeLock && !document.hidden) screen.current = await navigator.wakeLock.request("screen");
    } catch {}
  }
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    // Already agreed on this phone? Resume by itself when BillSoft is opened again.
    if (!location.hash && localStorage.device) start();
    const refresh = () => {
      if (!document.hidden && navigator.onLine) {
        keepScreenOn();
        wake.current?.();
      }
    };
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      running.current = false;
      wake.current?.();
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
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
      if (!localStorage.device) throw Error("This browser is not paired. Open the private invitation here first.");
      const credential = localStorage.device;
      confirmReport(false);
      toggle(true);
      keepScreenOn();
      set("Waiting for location permission…");
      while (running.current === session) {
        try {
          if (!navigator.onLine) throw Error("Offline · no report sent");
          set("Getting a fresh location…");
          const pos = await locate();
          if (running.current !== session) break;
          const { latitude: lat, longitude: lng, accuracy } = pos.coords;
          set("Location found · sending to BillSoft…");
          await api("report", credential, {
            lat,
            lng,
            accuracy,
            time: pos.timestamp,
          }, 12000);
          if (running.current !== session) {
            if (!running.current) await api("stop", credential);
            break;
          }
          confirmReport(true);
          set(
            lat.toFixed(5) + ", " + lng.toFixed(5) + " · Shared at " +
              new Date().toLocaleTimeString() +
              " · ±" +
              Math.round(accuracy) +
              " m",
          );
        } catch (e) {
          if (running.current === session) {
            confirmReport(false);
            if (e.code === 1 || e.message.startsWith("Device revoked")) {
              running.current = false;
              toggle(false);
              set(e.message);
              break;
            }
            set(e.message + " · retrying");
          }
        }
        if (running.current !== session) break;
        await new Promise(resolve => {
          const finish = () => { clearTimeout(timer); wake.current = null; resolve(); };
          const timer = setTimeout(finish, 20000);
          wake.current = finish;
        });
      }
    } catch (e) {
      running.current = false;
      toggle(false);
      set(e.message);
    }
  }
  async function stop() {
    running.current = false;
    wake.current?.();
    screen.current?.release?.();
    confirmReport(false);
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
        <div className={"pulse" + (on && confirmed ? " live" : "")}>
          <Icon d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z" />
        </div>
        <span className="eyebrow">BillSoft Device Tracking</span>
        <h1>{on ? (confirmed ? "Sharing your location" : "Waiting for a report") : "Share this location?"}</h1>
        <p className="lead">
          Your company manager can see this device’s latest coordinates,
          accuracy and time. The latest fix stays until replaced, cleared by
          Stop, or removed by the manager. Keep this page open during your
          shift.
        </p>
        <div className={"status" + (on && confirmed ? " on" : "")} role="status">
          {msg}
        </div>
        {on && <button className="btn" onClick={() => wake.current?.()}>Refresh location now</button>}
        <button className={on ? "btn ghost" : "btn"} onClick={on ? stop : start}>
          {on ? "Stop sharing" : "Allow and start sharing"}
        </button>
      </article>
    </div>
  );
}
const colors = { Inside: "#00866c", Outside: "#c63721", Uncertain: "#bb7500" };
const tone = { Inside: "ok", Outside: "bad", Uncertain: "warn" };
const STATUSES = ["All", "Inside", "Outside", "Uncertain", "Stale", "Paused", "Unpaired", "Inactive"];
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
  sync: "M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8M18.5 2v4h-4M5.5 22v-4h4",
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
  log: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 5h6M9 12h6M9 16h4",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3",
  power: "M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0",
  mail: "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm18 2-10 7L2 6",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z",
  check: "M20 6 9 17l-5-5",
  team: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
};
function Atlas({ rows, selected, pick, place, view, mine }) {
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
      const saved = new google.maps.Marker({
        map, position: center, title: d.label + " · Registered location",
        icon: { path: "M0 0 C-3 -5 -12 -14 -12 -22 A12 12 0 1 1 12 -22 C12 -14 3 -5 0 0 Z",
          fillColor: "#365ece", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
      });
      saved.addListener("click", () => pick(d.id));
      objects.push(saved);
      const position = reportedPoint(d);
      const current = livePoint(d);
      if (!position) continue;
      if (selected === d.id || rows.length === 1) {
        objects.push(new google.maps.Polyline({
          map, path: [center, position], geodesic: true, clickable: false,
          strokeColor: current ? "#3055bd" : "#687581", strokeOpacity: .85, strokeWeight: 2,
        }));
      }
      const marker = new google.maps.Marker({
        map,
        position,
        title: d.label + (current ? " · Current" : " · Last known") + " · " + distanceText(d),
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: selected === d.id ? 12 : 8,
          strokeWeight: 3,
          strokeColor: "white",
          fillColor: color,
          fillOpacity: 1,
        },
      });
      marker.addListener("click", () => pick(d.id));
      objects.push(marker);
      if (current && selected === d.id)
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
  useEffect(() => {
    if (!map || !mine) return;
    const position = {lat:mine.lat,lng:mine.lng};
    const marker = new google.maps.Marker({map,position,title:"My location",zIndex:10000,
      icon:{path:google.maps.SymbolPath.CIRCLE,scale:11,fillColor:"#7c3aed",fillOpacity:1,strokeColor:"white",strokeWeight:3}});
    const circle = new google.maps.Circle({map,center:position,radius:mine.accuracy,
      strokeColor:"#7c3aed",fillColor:"#7c3aed",strokeWeight:1,fillOpacity:.12,clickable:false});
    return () => { marker.setMap(null); circle.setMap(null); };
  }, [map,mine]);
  const boundsKey = JSON.stringify(mapPoints(rows, selected, view.mode, mine));
  useEffect(() => {
    if (!map) return;
    const points = JSON.parse(boundsKey);
    if (!points.length) { map.setCenter({lat:-6.3,lng:35}); map.setZoom(6); return; }
    if (points.every(p => p.lat === points[0].lat && p.lng === points[0].lng)) {
      map.setCenter(points[0]); map.setZoom(16); return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach(p => bounds.extend(p));
    map.fitBounds(bounds, 70);
  }, [map, selected, boundsKey, view]);
  useEffect(() => {
    if (!map) return;
    const sub = map.addListener("click", (e) =>
      place(e.latLng.lat(), e.latLng.lng()),
    );
    return () => sub.remove();
  }, [map, place]);
  if (!key) return <OpenMap {...{ rows, selected, pick, place, colors, view, mine }} />;
  return (
    <>
      <Script
        src={"https://maps.googleapis.com/maps/api/js?key=" + key}
        onReady={() =>
          init(
            new google.maps.Map(ref.current, {
              center: { lat: -6.3, lng: 35 },
              zoom: 6,
              streetViewControl: false,
            }),
          )
        }
      />
      <div className="map" ref={ref} />
    </>
  );
}
function MailCheck() {
  const [st, setSt] = useState(null),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => { api("mailstatus", "x").then(setSt).catch(() => {}); }, []);
  if (!st) return null;
  return (
    <div className={"mailbox " + (st.configured ? "ok" : "bad")}>
      <div>
        <b>{st.configured ? "Email is set up" : "Email is not set up yet"}</b>
        <small>{st.configured ? st.host + ":" + st.port + " · " + st.user : "Add SMTP_PASSWORD to send reset links and invitations."}</small>
        {msg && <small>{msg}</small>}
      </div>
      <button className="btn ghost sm" disabled={busy || !st.configured} onClick={async () => {
        setBusy(true); setMsg("");
        try { const r = await api("mailtest", "x"); setMsg(r.sent ? "Test email sent to " + r.to : "Failed: " + r.error); } catch (e) { setMsg(e.message); }
        setBusy(false);
      }}>{busy ? "Sending…" : "Send test"}</button>
    </div>
  );
}
const ACTIONS = { add: "Device registered", edit: "Device edited", delete: "Device removed", renew: "Pairing link replaced", "activate-device": "Device activated", "deactivate-device": "Device deactivated", adduser: "Manager invited", deluser: "Account removed", "activate-user": "Account activated", "deactivate-user": "Account deactivated", passwd: "Password changed", "password-set": "Password set", lookup: "IMEI lookup" };
const actionLabel = (a) => ACTIONS[a] || a;
function exportCsv(rows) {
  const cols = ["label", "phone", "wa", "active", "radius", "lat0", "lng0", "lat", "lng", "accuracy", "seen"];
  const cell = (v) => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const csv = [cols.concat(["status", "distance_m"]).join(",")]
    .concat(rows.map((d) => cols.map((c) => cell(d[c])).concat([cell(zone(d)), cell(distanceFromZone(d) == null ? "" : Math.round(distanceFromZone(d)))]).join(",")))
    .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "devices-" + new Date().toISOString().slice(0, 10) + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
}
function Modal({ onClose, label, children }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, []);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}
function Mark() {
  return (
    <p className="tm">BillSoft Device Tracking. © {new Date().getFullYear()} BillSoft. All rights reserved.</p>
  );
}
function Auth({ onDone }) {
  const [mode, setMode] = useState("signin"),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState(""),
    [show, setShow] = useState(false),
    [token, setToken] = useState("");
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("reset");
    if (t) {
      setToken(t);
      setMode("reset");
    }
  }, []);
  async function go(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    setBusy(true);
    setErr("");
    try {
      if (mode === "signin") {
        await api("signin", "x", f);
        onDone();
      } else if (mode === "forgot") {
        await api("forgot", "x", f);
        setMode("sent");
      } else if (mode === "reset") {
        if (f.password !== f.confirm) throw Error("The two passwords don’t match");
        await api("reset", token, { password: f.password });
        history.replaceState(null, "", "/");
        onDone();
      }
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  }
  const titles = {
    signin: ["Welcome back", "Sign in to manage devices and permitted areas."],
    forgot: ["Forgot your password?", "Enter your email and we’ll send you a secure link to set a new one."],
    sent: ["Check your inbox", "If that email belongs to a BillSoft Device Tracking account, a reset link is on its way. It expires in 1 hour."],
    reset: ["Choose a password", "Use at least 10 characters. You’ll be signed in right after."],
  }[mode];
  const pw = (name, label, auto) => (
    <label className="field">
      <span>{label}</span>
      <div className="withbtn">
        <input type={show ? "text" : "password"} name={name} placeholder="••••••••••" autoComplete={auto} minLength={mode === "reset" ? 10 : undefined} required />
        <button type="button" className="iconbtn" aria-label={show ? "Hide" : "Show"} onClick={() => setShow(!show)}>
          <Icon d={I.eye} />
        </button>
      </div>
    </label>
  );
  return (
    <div className="split">
      <section className="brandpane">
        <div className="gridbg" aria-hidden="true" />
        <div className="brandtop">
          <img src="/billsoft-mark.png" width="42" height="42" alt="" />
          <b>BillSoft</b><span className="edition">Device Tracking</span>
        </div>
        <div className="brandmid">
          <svg className="route-art" viewBox="0 0 520 205" aria-hidden="true">
            <g fill="none" stroke="#6ce3ca" strokeOpacity=".24">
              {Array.from({ length: 24 }, (_, i) => <path key={i} transform={`translate(${i*4} ${i*7})`} d="M-160 40 C30 75 30 -115 130 -36 S194 118 286 37 S392 -26 510 22"/> )}
            </g>
            <path d="M55 145 C158 142 110 65 219 108 S333 19 423 52" fill="none" stroke="#87ffdc" strokeWidth="3" strokeDasharray="4 7" strokeLinecap="round"/>
            {[[55,145],[219,108],[423,52]].map(([x,y]) => <g key={x} transform={`translate(${x} ${y})`}>
              <circle r="28" fill="#57e5bd" fillOpacity=".14" stroke="#57e5bd" strokeOpacity=".4"/>
              <circle r="11" fill="#59edc3" stroke="#123847" strokeWidth="4"/><circle r="4" fill="white"/>
            </g>)}
          </svg>
          <h2>Your fleet, <span>in view.</span></h2>
          <p>Find a company device, check its assigned zone and see when it last shared its location.</p>
        </div>
        <div className="brandfoot">
          <span>A product of <b>BillSoft</b></span>
          <Mark />
        </div>
      </section>
      <section className="formpane">
        <div className="formbox">
          <div className="mobileonly mobilebrand"><img src="/billsoft-mark.png" alt="" width="44" height="44"/> BillSoft Device Tracking</div>
          {mode === "sent" ? (
            <>
              <div className="okring"><Icon d={I.mail} size={26} /></div>
              <h1>{titles[0]}</h1>
              <p className="lead">{titles[1]}</p>
              <button className="btn ghost" onClick={() => setMode("signin")}>Back to sign in</button>
            </>
          ) : (
            <>
              <h1>{titles[0]}</h1>
              <p className="lead">{titles[1]}</p>
              <form onSubmit={go} className="stack">
                {mode !== "reset" && (
                  <label className="field">
                    <span>Email</span>
                    <input name="email" type="email" placeholder="you@company.com" autoComplete="email" autoFocus required />
                  </label>
                )}
                {mode === "signin" && pw("password", "Password", "current-password")}
                {mode === "reset" && (<>{pw("password", "New password", "new-password")}{pw("confirm", "Confirm password", "new-password")}</>)}
                {err && <div className="alert" role="alert">{err}</div>}
                <button className="btn" disabled={busy}>
                  {busy ? "Please wait…" : { signin: "Sign in", forgot: "Send reset link", reset: "Save and sign in" }[mode]}
                </button>
              </form>
              {mode === "signin" && (
                <button className="linkbtn" onClick={() => { setErr(""); setMode("forgot"); }}>Forgot password? · First time here?</button>
              )}
              {mode === "reset" && (
                <button className="linkbtn" onClick={() => { setErr(""); history.replaceState(null, "", "/"); setMode("forgot"); }}>Link not working? Request a new one</button>
              )}
              {mode === "forgot" && (
                <button className="linkbtn" onClick={() => { setErr(""); setMode("signin"); }}>← Back to sign in</button>
              )}
            </>
          )}
          <div className="mobileonly"><Mark /></div>
        </div>
      </section>
    </div>
  );
}
function AssetFields({device}) {
  return <fieldset>
    <legend>Asset & assignment</legend>
    <div className="row2 asset-grid">
      {Object.entries(fields).map(([name,title]) => (
        <label key={name} className="field"><span>{title}</span>
          <input name={name} maxLength={100} defaultValue={device?.asset?.[name] || ""} />
        </label>
      ))}
    </div>
    <label className="field"><span>Recovery status</span>
      <select name="recovery" defaultValue={device?.asset?.recovery || "Normal"}>
        {states.map(state => <option key={state}>{state}</option>)}
      </select>
    </label>
    <p className="hint">Optional · IMEI identifies a registered phone. Location still requires sharing on the paired device.</p>
    {[1,2].map(slot => {
      const suffix = device?.["suffix" + slot];
      return <div key={slot}>
        <label className="field"><span>IMEI {slot} {suffix && <i>· •••• {suffix}</i>}</span>
          <input name={"imei"+slot} autoComplete="off" inputMode="numeric" maxLength={22}
            placeholder={suffix ? "Leave blank to keep" : "15 digits"}
            onInput={e => e.target.setCustomValidity(!e.target.value || imei(e.target.value) ? "" : "Check the 15 digits and checksum")} />
        </label>
        {suffix && <label className="erase-slot"><input type="checkbox" name={"clear"+slot} /> Remove IMEI {slot}</label>}
      </div>
    })}
  </fieldset>;
}
export default function Home() {
  const [match,setMatch] = useState(""), [recovery,setRecovery] = useState("All");
  async function findIMEI(e) {
    e.preventDefault();
    const input = e.currentTarget.elements.lookup;
    const digits = imei(input.value);
    if (!digits) { input.setCustomValidity("Enter a valid 15-digit IMEI"); input.reportValidity(); return; }
    if (await lookupImei(digits)) input.value = "";
  }
  async function lookupImei(digits) {
    try {
      const result = await api("lookup","x",{imei:digits});
      choose("All"); search(""); setRecovery("All");
      setMatch(result.id || "missing"); pick(result.id || "");
      if (!result.id) notify("No registered device has that IMEI");
      return true;
    } catch (err) { notify(err.message); return false; }
  }
  const [mine, setMine] = useState(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");
  const [pairedHere, setPairedHere] = useState(false);
  useEffect(() => {
    function check() {
      try { setPairedHere(Boolean(localStorage.device)); } catch { setPairedHere(false); }
    }
    check();
    window.addEventListener("storage", check);
    return () => window.removeEventListener("storage", check);
  }, []);
  useEffect(() => {
    if (!mine) return;
    const expire = () => {
      if (Date.now() - mine.time >= 90000) {
        setMine(null);
        setNotice("Your location expired. Select Show my location for a new reading.");
      }
    };
    const timer = setTimeout(expire, Math.max(0, mine.time + 90001 - Date.now()));
    document.addEventListener("visibilitychange",expire);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange",expire); };
  }, [mine]);
  async function findMe() {
    setLocating(true);
    setNotice("");
    try {
      const {coords, timestamp} = await locate();
      if (Math.abs(Date.now()-timestamp) > 60000) throw Error("The browser returned an old position. Check your device clock and try again.");
      setMine({lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,time:timestamp});
      setView({mode:"mine"});
    } catch(e) {
      setMine(null);
      setNotice(e.message);
    } finally { setLocating(false); }
  }
  const [editing, edit] = useState(null),
    [filter, choose] = useState("All"),
    [copied, copy] = useState(false),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState(""),
    [inviteTo, setInviteTo] = useState(""),
    [me, setMe] = useState(null),
    [team, setTeam] = useState(null),
    [users, setUsers] = useState([]),
    [activity, setActivity] = useState(null),
    [mdm, setMdm] = useState(false),
    [syncing, setSyncing] = useState(false);
  const form = useRef();
  function place(lat, lng) {
    if (!form.current) return;
    form.current.elements.lat.value = lat.toFixed(6);
    form.current.elements.lng.value = lng.toFixed(6);
  }
  function notify(m) {
    setToast(m);
    setTimeout(() => setToast(""), 2800);
  }
  const [device, mode] = useState(false),
    [key, login] = useState(""),
    [rows, save] = useState([]),
    [q, search] = useState(""),
    [error, warn] = useState(""),
    [add, show] = useState(false),
    [invite, link] = useState(""),
    [selected, setSelected] = useState(""),
    [view, setView] = useState({mode:"both"}),
    [checking, setChecking] = useState(true);
  function pick(id) {
    setSelected(id);
    setView({mode:"both"});
  }
  function pickPin(id) {
    pick(id);
    requestAnimationFrame(() => document.querySelector(".card2.active")?.scrollIntoView({block:"nearest"}));
  }
  async function syncMdm(quiet) {
    setSyncing(true);
    try {
      const r = await api("mdmsync", "x");
      save(await api("list", "x"));
      if (!quiet) notify(r.updated ? r.updated + " device location" + (r.updated > 1 ? "s" : "") + " updated from Hexnode" : r.matched ? "Hexnode synced · no newer locations" : "Hexnode synced · no registered IMEIs matched (" + r.total + " phones read)");
    } catch (e) { if (!quiet) warn(e.message); }
    finally { setSyncing(false); }
  }
  async function enter() {
    const r = await api("session", "x");
    if (r.ok) {
      setMe(r.user);
      save(await api("list", "x"));
      login("x");
      api("mdmstatus", "x").then((m) => { if (m.configured) { setMdm(true); syncMdm(true); } }).catch(() => {});
    }
  }
  useEffect(() => {
    const dev = new URLSearchParams(location.search).has("device");
    mode(dev);
    if (dev) return setChecking(false);
    enter().catch(() => {}).finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    if (!mdm) return;
    const t = setInterval(() => syncMdm(true), 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [mdm]);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let request = 0;
    const refresh = () => {
      const seq = ++request;
      api("list", key, {}, 9000)
          .then((r) => {
            if (alive && seq === request) {
              save(r);
              warn("");
            }
          })
          .catch((e) => {
            if (!alive || seq !== request) return;
            save(rows => [...rows]);
            if (e.message === "Please sign in") location.reload();
            else warn("Refresh failed · showing cached positions");
          });
    };
    const timer = setInterval(refresh, 10000);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [key]);
  async function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    setBusy(true);
    try {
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
        pick("");
        link(location.origin + "/?device#" + result.invite);
        setInviteTo(f.whatsapp || f.number);
      } else notify("Changes saved");
      show(false);
      edit(null);
      search(""); setMatch(""); setRecovery("All");
      choose("All");
      save(await api("list", key));
      warn("");
    } catch (e) {
      warn(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (device) return <Reporter />;
  if (checking) return <div className="center" />;
  if (!key) return <Auth onDone={() => enter().catch((e) => alert(e.message))} />;
  const count = (v) => rows.filter((d) => v === "All" || zone(d) === v).length;
  const filtered = rows.filter(
    (d) =>
      (filter === "All" || filter === zone(d)) &&
      (!match || d.id === match) &&
      (recovery === "All" || (d.asset?.recovery || "Normal") === recovery) &&
      [d.label, d.phone, d.wa, d.suffix1, d.suffix2, ...Object.values(d.asset || {})].filter(Boolean).some((s) =>
        s.toLowerCase().replaceAll(" ", "").includes(q.toLowerCase().replaceAll(" ", "")),
      ),
  );
  const chosen = filtered.find(d => d.id === selected);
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
  const refreshUsers = async () => setUsers(await api("users", "x"));
  const hasDrawer = Boolean(add || chosen);
  const detailUi = chosen && !add ? (() => { const d = chosen, z = zone(d); return (
    <aside className="drawer" aria-label="Device details">
      <header className="drawerhead">
        <div>
          <span className={"badge " + (tone[z] || "idle")}>{z}</span>
          <h2>{d.label}</h2>
          {d.asset?.assetTag && <small>{d.asset.assetTag}</small>}
        </div>
        <button className="iconbtn sm" aria-label="Close details" onClick={() => pick("")}><Icon d={I.close} size={18} /></button>
      </header>
      <div className="detail">
                      <div className="locations">
                        <b>{reportedPoint(d) ? distanceText(d) + " from registered pin" : "Registered location"}</b>
                        <small>{reportedPoint(d) ? (livePoint(d) ? "Straight-line distance · latest report" : "Straight-line distance · last known only") : "Waiting for a device report"}</small>
                        <a target="_blank" rel="noreferrer" href={"https://www.google.com/maps/search/?api=1&query="+d.lat0+","+d.lng0}>
                          <span className="pin-key"/> Saved pin · View on Maps ↗
                        </a>
                        <small>{d.lat0.toFixed(5)}, {d.lng0.toFixed(5)}</small>
                        {reportedPoint(d) && <a target="_blank" rel="noreferrer" href={"https://www.google.com/maps/search/?api=1&query="+d.lat+","+d.lng}>
                          <span className="report-key" style={{background:colors[z] || "#667589"}}/> {livePoint(d) ? "Current" : "Last known"} · View on Maps ↗
                        </a>}
                      </div>
                      {!livePoint(d) && d.active && <p role="status">{d.paired ? "No current location. Open /?device in the paired browser, allow location and start sharing." : "Open the invitation on the device to start sharing. The saved zone is only a boundary."}</p>}
                      <dl>
                        {Object.entries(fields).map(([name,title]) => d.asset?.[name] &&
                          <div key={name}><dt>{title}</dt><dd>{d.asset[name]}</dd></div>)}
                        {[1,2].map(slot => d["suffix"+slot] && <div key={slot}><dt>IMEI {slot}</dt><dd>•••• {d["suffix"+slot]}</dd></div>)}
                        <div><dt>Recovery</dt><dd>{d.asset?.recovery || "Normal"}</dd></div>
                        <div><dt>Phone</dt><dd>{d.phone}</dd></div>
                        <div><dt>WhatsApp</dt><dd>{d.wa}</dd></div>
                        <div><dt>Zone</dt><dd>{d.radius} m</dd></div>
                        <div><dt>Status</dt><dd>{d.active ? "Active" : "Deactivated"}</dd></div>
                        {d.seen && <div><dt>Accuracy</dt><dd>±{Math.round(d.accuracy)} m</dd></div>}
                        {d.seen && <div className="wide"><dt>{z === "Stale" ? "Last known · not current" : "Latest report"}</dt><dd>{new Date(d.seen).toLocaleString()}<br />{d.lat.toFixed(5)}, {d.lng.toFixed(5)}</dd></div>}
                      </dl>
                      <div className="actions">
                        <button className="btn ghost sm" onClick={() => { edit(d); show(true); link(""); scrollTop(); }}>
                          <Icon d={I.edit} size={16} /> Edit
                        </button>
                        <button className="btn ghost sm" onClick={async () => {
                          if (!confirm("Disconnect this device, clear its last position and issue a new link?")) return;
                          try {
                            const result = await api("renew", key, { id: d.id });
                            copy(false);
                            link(location.origin + "/?device#" + result.invite);
                            setInviteTo(d.wa);
                            show(false);
                            save(await api("list", key));
                            scrollTop();
                          } catch (e) { warn(e.message); }
                        }}>
                          <Icon d={I.link} size={16} /> New link
                        </button>
                        <button className="btn danger sm" onClick={async () => {
                          if (confirm("Revoke this device and erase its record?"))
                            try { await api("delete", key, { id: d.id }); pick(""); save(await api("list", key)); notify("Device removed"); } catch (e) { warn(e.message); }
                        }}>
                          <Icon d={I.trash} size={16} /> Remove
                        </button>
                      </div>
                    </div>
    </aside>
  ); })() : null;
  return (
    <div className="app">
      <header className="appbar">
        <div className="brand">
          <img src="/billsoft-mark.png" width="36" height="36" alt="" />
          <div className="brandtext">
            <h1>BillSoft</h1>
            <span className="eyebrow">Device Tracking</span>
          </div>
        </div>
        <label className="search appsearch">
          <Icon d={I.search} />
          <input placeholder="Search devices, or paste a full IMEI to locate it" value={q} onChange={(e) => {
            setMatch("");
            const v = e.target.value;
            if (/^[\d\s-]{15,22}$/.test(v) && imei(v)) { lookupImei(imei(v)); return; }
            search(v);
          }} />
        </label>
        <div className="appactions">
          <button className="btn primary sm" onClick={() => { edit(null); show(!add); link(""); pick(""); }}>
            <Icon d={add ? I.close : I.plus} size={16} /><span>{add ? "Cancel" : "Register device"}</span>
          </button>
          <button className={"iconbtn" + (team ? " on" : "")} title="Team" aria-label="Team" onClick={async () => {
            if (team) return setTeam(null);
            setTeam(true);
            try { await refreshUsers(); } catch (e) { warn(e.message); }
          }}><Icon d={I.team} /></button>
          <button className={"iconbtn" + (activity ? " on" : "")} title="Activity log" aria-label="Activity log" onClick={async () => {
            if (activity) return setActivity(null);
            setActivity([]);
            try { setActivity(await api("audit", "x")); } catch (e) { warn(e.message); setActivity(null); }
          }}><Icon d={I.log} /></button>
          {mdm && <button className={"iconbtn" + (syncing ? " on" : "")} title="Sync locations from Hexnode MDM" aria-label="Sync from Hexnode" disabled={syncing} onClick={() => syncMdm(false)}><Icon d={I.sync} /></button>}
          <button className="iconbtn" title="Export devices (CSV)" aria-label="Export devices as CSV" onClick={() => exportCsv(rows)}><Icon d={I.download} /></button>
          <span className="divider" />
          <div className="usermenu" title={me?.email}>
            <span className="avatar">{(me?.name || me?.email || "?").trim()[0]?.toUpperCase()}</span>
            <span className="uname">{me?.name || me?.email}</span>
          </div>
          <button className="iconbtn" title="Sign out" aria-label="Sign out" onClick={() => api("logout", "x").finally(() => location.reload())}><Icon d={I.out} /></button>
        </div>
      </header>
      {error && <div className="banner" role="alert">{error}<button aria-label="Dismiss" onClick={() => warn("")}><Icon d={I.close} size={14} /></button></div>}
      <div className={"workspace" + (hasDrawer ? " has-drawer" : "")}>
        <section className="listpane">
          <div className="stats">
            {stats.map(([name, n, f, t]) => (
              <button key={name} className={"stat " + t + (filter === f && f !== "All" ? " on" : "")} onClick={() => choose(f === filter ? "All" : f)}>
                <b>{n}</b>
                <span>{name}</span>
              </button>
            ))}
          </div>
          <form className="imeibox" onSubmit={findIMEI}>
            <Icon d={I.target} size={17} />
            <input required autoComplete="off" aria-label="Full IMEI" name="lookup" inputMode="numeric" maxLength={22}
              onInput={e=>e.target.setCustomValidity("")} placeholder="Locate by IMEI · 15 digits" />
            <button className="btn sm">Locate</button>
          </form>
          {match && <button className="matchbar" onClick={()=>{setMatch("");pick("")}}>
            {match === "missing" ? "IMEI not registered" : "Exact IMEI result"} <span>Clear ×</span>
          </button>}
          <div className="filterrow">
            <div className="chips" role="tablist" aria-label="Filter by status">
            {STATUSES.map((v) => (
              <button key={v} className={"chip" + (filter === v ? " on" : "")} onClick={() => choose(v)}>{v} <em>{count(v)}</em></button>
            ))}
          </div>
            <select aria-label="Recovery filter" value={recovery} onChange={e=>setRecovery(e.target.value)}>
              <option value="All">All assets</option>
              {states.map(state => <option key={state}>{state}</option>)}
            </select>
          </div>
          <div className="listscroll">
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
                <li key={d.id} className={"card2" + (open ? " active" : "") + (d.active ? "" : " off")}>
                  <div className="rowwrap">
                    <button className="row" onClick={() => pick(open ? "" : d.id)} aria-expanded={open}>
                      <span className={"dot " + (tone[z] || "idle")} />
                      <span className="who">
                        <b>{d.label}</b>
                        {d.asset?.assetTag && <small>{d.asset.assetTag}</small>}
                        {d.asset?.recovery && d.asset.recovery !== "Normal" && <strong className="asset-flag">{d.asset.recovery}</strong>}
                        <small>{reportedPoint(d)
                          ? distanceText(d) + " from pin · " + (d.source === "mdm" ? "via MDM · " : "") + (livePoint(d) ? "updated " : "last known ") + ago(d.seen)
                          : "No location reported"}</small>
                      </span>
                      <span className={"badge " + (tone[z] || "idle")}>{z}</span>
                    </button>
                    <button className={"switch" + (d.active ? " on" : "")} role="switch" aria-checked={d.active} aria-label={(d.active ? "Deactivate " : "Activate ") + d.label} title={d.active ? "Deactivate device" : "Activate device"} onClick={async () => {
                      try { await api("setdevice", key, { id: d.id, active: !d.active }); save(await api("list", key)); notify(d.active ? d.label + " deactivated" : d.label + " activated"); } catch (e) { warn(e.message); }
                    }}><i /></button>
                  </div>
                                  </li>
              );
            })}
          </ul>
          </div>
          <footer className="listfoot">
            <div className="legend">
            <div className="legend-items">
              <span><i className="dot ok" /> Inside</span>
              <span><i className="dot bad" /> Outside</span>
              <span><i className="dot warn" /> Uncertain</span>
              <span><i className="dot idle" /> No recent fix</span>
            </div>
            <p>Blue pins mark saved locations. Grey dots show last known reports after 90 seconds.</p>
          </div>
            <Mark />
          </footer>
        </section>
        <div className="mapcol">
<div className="map-frame">
        <section className="my-position">
            <button className="btn ghost sm" disabled={locating} onClick={findMe}>
              <Icon d={I.target} size={17}/>{locating ? "Locating…" : mine ? "Refresh my location" : "Show my location"}
            </button>
            <div role="status">
              {notice || (mine ? <>
                <b>My location · ±{Math.round(mine.accuracy)} m</b>
                <div>{mine.lat.toFixed(5)}, {mine.lng.toFixed(5)} · {new Date(mine.time).toLocaleTimeString()}</div>
                {chosen && <div>{distanceText({...chosen,...mine,seen:new Date(mine.time).toISOString()})} from the selected saved pin</div>}
                <button className="linkbtn" onClick={()=>setView({mode:"mine"})}>Centre on me</button>
                <button className="linkbtn" onClick={()=>{setMine(null);setView({mode:"both"})}}>Hide</button>
              </> : "Check this browser’s position without updating a fleet device.")}
            </div>
            {pairedHere && <a href="/?device" target="_blank" rel="noreferrer">Open location sharing for this paired browser ↗</a>}
          </section>
        <Atlas mine={mine} place={place} rows={filtered} selected={selected} pick={pickPin} view={view} />
        {chosen && <div className="map-switch">
          <button onClick={()=>setView({mode:"saved"})} aria-pressed={view.mode==="saved"}>Saved pin</button>
          {reportedPoint(chosen) && <>
            <button onClick={()=>setView({mode:"report"})} aria-pressed={view.mode==="report"}>{livePoint(chosen) ? "Current" : "Last known"}</button>
            <button onClick={()=>setView({mode:"both"})} aria-pressed={view.mode==="both"}>Both · {distanceText(chosen)}</button>
          </>}
          <button aria-label="Show fleet" onClick={()=>pick("")}>×</button>
        </div>}
        <div className="map-summary"><span className="dot ok"/>{filtered.filter(d=>livePoint(d)).length} reporting <span>of {filtered.length} shown</span></div>
      </div>
        </div>
        {add ? (
          <aside className="drawer formdrawer" aria-label="Device form">
            <div className="drawerscroll">
              <form className="panel formpanel" ref={form} key={editing?.id || "new"} onSubmit={submit}>
              <div className="panelhead"><b>{editing ? "Edit device" : "New device"}</b><small className="reqnote"><b className="req">*</b> required</small></div>
              <fieldset>
                <legend>Device</legend>
                <label className="field"><span>Name<b className="req" aria-hidden="true"> *</b></span><input name="label" required maxLength={60} placeholder="e.g. Sales phone" defaultValue={editing?.label} /></label>
                <div className="row2">
                  <label className="field"><span>Phone<b className="req" aria-hidden="true"> *</b></span><input name="number" required placeholder="+255 7XX XXX XXX" defaultValue={editing?.phone} /></label>
                  <label className="field"><span>WhatsApp <i>(optional)</i></span><input name="whatsapp" placeholder="Same as phone" defaultValue={editing?.wa} /></label>
                </div>
              </fieldset>
              <AssetFields device={editing} />
              <fieldset>
                <legend>Allowed zone</legend>
                <p className="hint">Click anywhere on the map to fill the centre, or use your current position.</p>
                <div className="row2">
                  <label className="field"><span>Latitude<b className="req" aria-hidden="true"> *</b></span><input name="lat" type="number" step="any" required placeholder="-6.8165" defaultValue={editing?.lat0} /></label>
                  <label className="field"><span>Longitude<b className="req" aria-hidden="true"> *</b></span><input name="lng" type="number" step="any" required placeholder="39.2803" defaultValue={editing?.lng0} /></label>
                </div>
                <button type="button" className="btn ghost" onClick={() =>
                  locate().then(p => place(p.coords.latitude, p.coords.longitude)).catch(e => warn(e.message))}>
                  <Icon d={I.target} /> Use my current location
                </button>
                <label className="field"><span>Radius <i>(metres, 10–500000)</i><b className="req" aria-hidden="true"> *</b></span><input name="radius" type="number" step={1} required defaultValue={editing?.radius ?? 200} /></label>
              </fieldset>
              <button className="btn" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Create pairing link"}</button>
            </form>
            </div>
          </aside>
        ) : detailUi}
      </div>
      {activity && <Modal onClose={() => setActivity(null)} label="Activity log">
        <section className="panel">
              <div className="panelhead">
                <b>Activity log</b>
                <button className="iconbtn sm" aria-label="Close" onClick={() => setActivity(null)}><Icon d={I.close} size={16} /></button>
              </div>
              {!activity.length && <p className="hint">No activity recorded yet.</p>}
              <ul className="activity">
                {activity.slice(0, 40).map((a, i) => (
                  <li key={i}>
                    <span className="when">{new Date(a.at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
                    <span className="what"><b>{actionLabel(a.action)}</b>{a.target ? " · " + a.target : ""}</span>
                    <span className="who2">{a.actor}</span>
                  </li>
                ))}
              </ul>
              <p className="hint">Showing the latest {Math.min(40, activity.length)}. Entries are kept for 90 days.</p>
            </section>
      </Modal>}
      {team && <Modal onClose={() => setTeam(null)} label="Team accounts">
        <section className="panel">
              <div className="panelhead">
                <b>Team accounts</b>
                <button className="iconbtn sm" aria-label="Close" onClick={() => setTeam(null)}><Icon d={I.close} size={16} /></button>
              </div>
              <ul className="users">
                {users.map((u) => (
                  <li key={u.id} className={u.active ? "" : "off"}>
                    <div className="uinfo">
                      <b>{u.name || u.email}{u.email === me?.email && <em> (you)</em>}</b>
                      <small>{u.email}{!u.has_password && " · invite pending"}{!u.active && " · deactivated"}</small>
                    </div>
                    {u.email !== me?.email && (
                      <div className="uact">
                        {!u.has_password && u.active && (
                          <button className="iconbtn sm" title="Resend invite" aria-label="Resend invite" onClick={async () => {
                            try { const r = await api("resend", "x", { id: u.id }); notify(r.sent ? "Invite sent" : "Not sent: " + (r.error || "email is not configured")); } catch (e) { warn(e.message); }
                          }}><Icon d={I.mail} size={16} /></button>
                        )}
                        <button className={"switch" + (u.active ? " on" : "")} role="switch" aria-checked={u.active} aria-label={(u.active ? "Deactivate " : "Activate ") + u.email} onClick={async () => {
                          try { await api("setuser", "x", { id: u.id, active: !u.active }); await refreshUsers(); notify(u.active ? "Account deactivated" : "Account activated"); } catch (e) { warn(e.message); }
                        }}><i /></button>
                        <button className="iconbtn sm" aria-label={"Remove " + u.email} onClick={async () => {
                          if (!confirm("Permanently remove " + u.email + "?")) return;
                          try { await api("deluser", "x", { id: u.id }); await refreshUsers(); notify("Account removed"); } catch (e) { warn(e.message); }
                        }}><Icon d={I.trash} size={16} /></button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <MailCheck />
              <form className="stack" onSubmit={async (e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.target));
                try { const r = await api("adduser", "x", f); e.target.reset(); await refreshUsers(); notify(r.sent ? "Invitation emailed" : "Account created, email not sent: " + (r.error || "not configured")); warn(""); } catch (er) { warn(er.message); }
              }}>
                <legend>Invite a manager</legend>
                <input name="name" placeholder="Full name" required />
                <input name="email" type="email" placeholder="email@company.com" required />
                <button className="btn ghost">Send invitation</button>
              </form>
              <form className="stack" onSubmit={async (e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.target));
                try { await api("passwd", "x", f); e.target.reset(); notify("Password changed"); warn(""); } catch (er) { warn(er.message); }
              }}>
                <legend>Change my password</legend>
                <input name="password" type="password" placeholder="new password (10+ characters)" autoComplete="new-password" minLength={10} required />
                <button className="btn ghost">Update password</button>
              </form>
            </section>
      </Modal>}
      {invite && <Modal onClose={() => link("")} label="Pairing link">
        <section className="panel invite">
              <div className="panelhead">
                <b>Pairing link ready</b>
                <button className="iconbtn sm" aria-label="Dismiss" onClick={() => link("")}><Icon d={I.close} size={16} /></button>
              </div>
              <p>Private and single-use · expires in 15 minutes. Send it only to the intended person.</p>
              <a href={invite} target="_blank" rel="noreferrer" className="btn ghost sm">Pair this browser ↗</a>
              <input readOnly value={invite} onFocus={(e) => e.target.select()} />
              <div className="row2">
                <button className="btn" onClick={async () => {
                  try { await navigator.clipboard.writeText(invite); copy(true); notify("Link copied"); } catch { warn("Select and copy the link manually"); }
                }}>
                  <Icon d={I.link} /> {copied ? "Copied" : "Copy link"}
                </button>
                {inviteTo && (
                  <a className="btn wa" target="_blank" rel="noreferrer" href={waLink(inviteTo)}>
                    <Icon d={I.chat} /> WhatsApp
                  </a>
                )}
              </div>
            </section>
      </Modal>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
