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
    <article>
      <small>BILLSOFT / DEVICE</small>
      <h1>Share this location?</h1>
      <p>
        Your company manager can see this device’s latest coordinates, accuracy
        and time. The latest fix stays until replaced, cleared by Stop or
        removed by the manager. Keep this page open during your shift.
      </p>
      <b>{msg}</b>
      <button onClick={on ? stop : start}>
        {on ? "Stop sharing" : "Allow and start sharing"}
      </button>
    </article>
  );
}
const colors = { Inside: "#00866c", Outside: "#c63721", Uncertain: "#bb7500" };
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
    [copied, copy] = useState(false);
  const form = useRef();
  function place(lat, lng) {
    if (!form.current) return;
    form.current.elements.lat.value = lat.toFixed(6);
    form.current.elements.lng.value = lng.toFixed(6);
  }
  const [device, mode] = useState(false),
    [key, login] = useState(""),
    [rows, save] = useState([]),
    [q, search] = useState(""),
    [error, warn] = useState(""),
    [add, show] = useState(false),
    [invite, link] = useState(""),
    [selected, pick] = useState("");
  useEffect(() => mode(location.search === "?device"), []);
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
    const f = Object.fromEntries(new FormData(e.target)),
      password = key || f.password;
    try {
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
        if (result.invite) link(location.origin + "/?device#" + result.invite);
        show(false);
        edit(null);
        search("");
        choose("All");
      }
      save(await api("list", password));
      login(password);
      warn("");
    } catch (e) {
      warn(e.message);
    }
  }
  if (device) return <Reporter />;
  if (!key)
    return (
      <article>
        <small>BILLSOFT / DEVICE OPERATIONS</small>
        <h1>TrackX</h1>
        <p>
          Manage company devices, check permitted areas and review the latest
          shared locations.
        </p>
        <form onSubmit={submit}>
          <input
            type="password"
            name="password"
            placeholder="Manager access key"
            required
          />
          <button>Open device map →</button>
          {error}
        </form>
      </article>
    );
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
  return (
    <main>
      <aside>
        <small>BILLSOFT / DEVICE OPERATIONS</small>
        <h1>TrackX</h1>
        <p>
          {filtered.length} devices ·{" "}
          {filtered.filter((d) => zone(d) === "Outside").length} outside zone
        </p>
        <button
          onClick={() => {
            edit(null);
            show(!add);
            link("");
          }}
        >
          {add ? "Cancel" : "+ Register device"}
        </button>
        {error && <p role="alert">{error}</p>}
        {invite && (
          <section>
            Private one-use link · expires in 15 min
            <input readOnly value={invite} onFocus={(e) => e.target.select()} />
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invite);
                  copy(true);
                } catch {
                  warn("Select and copy the link manually");
                }
              }}
            >
              {copied ? "Copied" : "Copy invitation"}
            </button>
            <button onClick={() => link("")}>Dismiss</button>
          </section>
        )}
        {add && (
          <form ref={form} key={editing?.id || "new"} onSubmit={submit}>
            <b>{editing ? "Edit device" : "New device"}</b>
            <p>
              Click the map to fill the zone centre, or enter coordinates below.
            </p>
            {Object.entries({
              label: "Device name · e.g. Sales desktop",
              number: "Phone with country code (+255…)",
              whatsapp: "WhatsApp (+…) if different",
              lat: "Zone latitude",
              lng: "Zone longitude",
              radius: "Allowed radius in metres",
            }).map(([name, title]) => (
              <label key={name}>
                {title}
                <input
                  name={name}
                  required={name !== "whatsapp"}
                  type={
                    ["lat", "lng", "radius"].includes(name) ? "number" : "text"
                  }
                  step={name === "radius" ? 1 : "any"}
                  defaultValue={
                    editing
                      ? ({
                          number: editing.phone,
                          whatsapp: editing.wa,
                          lat: editing.lat0,
                          lng: editing.lng0,
                        }[name] ?? editing[name])
                      : name === "radius"
                        ? 500
                        : undefined
                  }
                />
              </label>
            ))}
            <button>{editing ? "Save changes" : "Create pairing link"}</button>
          </form>
        )}
        <input
          placeholder="Search number or device"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Filter by status"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          {[
            "All",
            "Inside",
            "Outside",
            "Uncertain",
            "Stale",
            "Paused",
            "Unpaired",
          ].map((v) => (
            <option key={v} value={v}>
              {v} ({rows.filter((d) => v === "All" || zone(d) === v).length})
            </option>
          ))}
        </select>
        {!filtered.length && (
          <p>
            {rows.length
              ? "No matching devices"
              : "Register your first company device to begin."}
          </p>
        )}
        <p>
          Hollow pins show assigned zones only. Stale means no update for 90
          seconds.
        </p>
        {filtered.map((d) => (
          <section key={d.id} className={selected === d.id ? "active" : ""}>
            <button className="row" onClick={() => pick(d.id)}>
              <strong style={{ color: colors[zone(d)] }}>{zone(d)}</strong>
              <b>{d.label}</b>
              <br />
              WA {d.wa}
            </button>
            {d.seen && (
              <p>
                {new Date(d.seen).toLocaleString()} · ±{Math.round(d.accuracy)}{" "}
                m
              </p>
            )}
            {selected === d.id && (
              <>
                <p>
                  Phone {d.phone} · Zone {d.radius} m<br />
                  {d.seen && [d.lat, d.lng].join(", ")}
                </p>
                {d.seen && (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={
                      "https://www.google.com/maps/search/?api=1&query=" +
                      d.lat +
                      "," +
                      d.lng
                    }
                  >
                    Open in Google Maps ↗
                  </a>
                )}
                <button
                  onClick={() => {
                    edit(d);
                    show(true);
                    link("");
                    document.querySelector("aside").scrollTop = 0;
                  }}
                >
                  Edit device and zone
                </button>
                <button
                  className="secondary"
                  onClick={async () => {
                    if (
                      !confirm(
                        "Disconnect this device, clear its last position and issue a new link?",
                      )
                    )
                      return;
                    try {
                      const result = await api("renew", key, { id: d.id });
                      copy(false);
                      link(location.origin + "/?device#" + result.invite);
                      show(false);
                      save(await api("list", key));
                      document.querySelector("aside").scrollTop = 0;
                    } catch (e) {
                      warn(e.message);
                    }
                  }}
                >
                  Replace pairing link
                </button>
                <button
                  className="remove"
                  onClick={async () => {
                    if (confirm("Revoke this device and erase its record?"))
                      try {
                        await api("delete", key, { id: d.id });
                        save(await api("list", key));
                      } catch (e) {
                        warn(e.message);
                      }
                  }}
                >
                  Remove device
                </button>
              </>
            )}
          </section>
        ))}
        <button className="remove" onClick={() => location.reload()}>
          Sign out
        </button>
      </aside>
      <Atlas place={place} rows={filtered} selected={selected} pick={pick} />
    </main>
  );
}
