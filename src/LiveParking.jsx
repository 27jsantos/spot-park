import React, { useState, useEffect } from "react";
import { MapContainer, TileLayer, Marker, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { supabase } from "./supabaseClient";
import LotMap from "./LotMap";
import LotSetup from "./LotSetup";
import AddressInput from "./AddressInput";
import { withBestCounts, noCount, noCountText } from "./liveLot";

function GrabMap({ onMap }) {
  const map = useMap();
  useEffect(() => { onMap(map); }, [map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
const searchPin = L.divIcon({ className: "", html: '<div style="width:18px;height:18px;border-radius:9px;background:#7C3AED;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

// Live Parking Spots: busy lots watched by cameras, with how many spots are open right now.
// Real lots come from the "parking_lots" table once it exists.
// Until then, the admin account sees a few sample lots so the page can be checked.

const GREEN = "#16A34A";
const ORANGE = "#E08A00";
const RED = "#DC2626";
const DEFAULT_CENTER = [40.6546, -73.5594];

const GRAY = "#64748B";

function lotColor(lot) {
  if (noCount(lot)) return GRAY;
  if (!lot.open_spots) return RED;
  if (lot.open_spots / Math.max(lot.total_spots, 1) < 0.15) return ORANGE;
  return GREEN;
}
function lotTextColor(lot) {
  const c = lotColor(lot);
  if (c === GRAY) return "#334155";
  return c === GREEN ? "#0E7A35" : c === ORANGE ? "#A85A00" : "#B91C1C";
}
function lotLabel(lot) {
  if (noCount(lot)) return lot.count_source === "dark" ? "Too Dark" : "Offline";
  return lot.open_spots ? lot.open_spots + " Open" : "Full";
}

function distanceMiles(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sampleLots(center) {
  const c = center || DEFAULT_CENTER;
  const rows = [
    ["Main Street Lot", 0.004, -0.003, 12, 40, 4],
    ["Oak Avenue Garage", -0.006, 0.005, 27, 120, 6],
    ["City Hall Lot", 0.008, 0.007, 3, 30, 3],
    ["Grace Church Lot", -0.009, -0.008, 8, 25, 2],
    ["Park Blvd Plaza", 0.012, -0.011, 0, 60, 5],
  ];
  return rows.map((r, i) => ({
    id: "sample-" + i,
    name: r[0] + " (Sample)",
    latitude: c[0] + r[1],
    longitude: c[1] + r[2],
    open_spots: r[3],
    total_spots: r[4],
    price: r[5],
    updated_at: new Date().toISOString(),
  }));
}

function agoText(iso) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 5) return "Updated Just Now";
  if (s < 60) return "Updated " + s + " Sec Ago";
  const m = Math.round(s / 60);
  if (m < 60) return "Updated " + m + " Min Ago";
  return "Updated " + Math.round(m / 60) + " Hr Ago";
}

function pinIcon(lot) {
  const c = lotColor(lot);
  return L.divIcon({
    className: "",
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);position:absolute;left:0;top:0"><div style="background:${c};color:#fff;font-weight:800;font-size:13px;padding:0 10px;height:34px;display:flex;align-items:center;border-radius:18px;border:3px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.25);white-space:nowrap;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">${lotLabel(lot)}</div><div style="width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:9px solid ${c};margin-top:-2px"></div></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function FlyTo({ target }) {
  const map = useMap();
  useEffect(() => { if (target) map.setView(target.center, target.zoom); }, [target]);
  return null;
}

const directionsUrl = (lat, lng) => (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "https://maps.apple.com/?dirflg=d&daddr=" : "https://www.google.com/maps/dir/?api=1&destination=") + lat + "," + lng;

export default function LiveParking({ onBack, onListLot, isAdmin }) {
  const [mapObj, setMapObj] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [searched, setSearched] = useState(null);
  const [lots, setLots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [usingSamples, setUsingSamples] = useState(false);
  const [userPos, setUserPos] = useState(null);
  const [target, setTarget] = useState(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const [mapView, setMapView] = useState("map");
  const [mapLot, setMapLot] = useState(null);
  const [editLot, setEditLot] = useState(null);

  async function load(pos) {
    let rows = [];
    try {
      const { data, error } = await supabase.from("parking_lots").select("*");
      if (!error && data) rows = data.filter((l) => l.latitude && l.longitude);
    } catch (e) {}
    if (rows.length === 0 && isAdmin) {
      rows = sampleLots(pos);
      setUsingSamples(true);
    } else {
      setUsingSamples(false);
    }
    if (rows.length && !String(rows[0].id).startsWith("sample-")) rows = await withBestCounts(rows);
    setLots(rows);
    setLoading(false);
  }

  useEffect(() => {
    let alive = true;
    let t = null;
    let here = null;
    load(null); // show the lots right away, don't wait for the location question
    t = setInterval(() => load(here), 15000); // refresh the live counts every 15 seconds
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((p) => {
        if (!alive) return;
        here = [p.coords.latitude, p.coords.longitude];
        setUserPos(here); setTarget({ center: here, zoom: 14 });
        load(here);
      }, () => {}, { timeout: 8000 });
    }
    return () => { alive = false; if (t) clearInterval(t); };
  }, []);

  const sorted = lots
    .map((l) => ({ ...l, distance: userPos ? Math.round(distanceMiles(userPos[0], userPos[1], l.latitude, l.longitude) * 10) / 10 : null }))
    .sort((a, b) => (a.distance == null ? 0 : a.distance - (b.distance == null ? 0 : b.distance)));

  function openLot(lot) {
    setTarget({ center: [lot.latitude, lot.longitude], zoom: 16 });
    setPicked(lot);
    setOpen(false);
  }

  if (editLot) {
    return <LotSetup lot={editLot} onClose={(saved) => { const l = editLot; setEditLot(null); if (saved) setMapLot(l); }} />;
  }
  if (mapLot) {
    return <LotMap driver lot={mapLot} onBack={() => setMapLot(null)} canEdit={isAdmin} onEdit={() => { setEditLot(mapLot); setMapLot(null); }} />;
  }

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0, boxSizing: "border-box" }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, overflow: "hidden", padding: 14, display: "flex", flexDirection: "column", height: "calc(100vh - 26px)", minHeight: 620 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <button onClick={onBack} style={{ background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 14px", minHeight: 44, color: "#FFFFFF", cursor: "pointer", fontSize: 13 }}>← Back</button>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#DDF5E5", color: "#0E6B2E", fontWeight: 800, fontSize: 12, borderRadius: 20, padding: "5px 10px" }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: GREEN, display: "block" }} />Live
          </span>
        </div>
        <h1 style={{ margin: "0 0 22px", color: "#FFFFFF", fontSize: 28, fontWeight: 700, fontStyle: "italic", fontFamily: "'Playfair Display', serif", textDecoration: "underline", textAlign: "center" }}>Live Parking Spots</h1>
        {onListLot && (
          <button type="button" onClick={onListLot} style={{ background: "#16A34A", color: "#FFFFFF", border: "none", borderRadius: 10, minHeight: 44, fontSize: 15, fontWeight: 800, cursor: "pointer", marginBottom: 10 }}>+ List A Live Spot Or Lot</button>
        )}

        <div style={{ flex: 1, position: "relative", borderRadius: 20, overflow: "hidden" }}>
          <MapContainer center={DEFAULT_CENTER} zoom={14} zoomControl={false} style={{ height: "100%", width: "100%" }}>
            <GrabMap onMap={setMapObj} />
            {mapView === "satellite" ? (
              <>
                <TileLayer key="sat" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Tiles &copy; Esri" maxZoom={19} />
                <TileLayer key="sat-roads" url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}" />
                <TileLayer key="sat-names" url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" />
              </>
            ) : (
              <TileLayer key="map" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
            )}
            <FlyTo target={target} />
            {searched && <Marker position={[searched.lat, searched.lng]} icon={searchPin} zIndexOffset={1000} />}
            {sorted.map((lot) => (
              <Marker key={lot.id} position={[lot.latitude, lot.longitude]} icon={pinIcon(lot)} eventHandlers={{ click: () => openLot(lot) }} />
            ))}
          </MapContainer>

          {/* Same map controls as the home screen (no train button) */}
          <div style={{ position: "absolute", top: 10, left: 10, right: 10, background: "#FFFFFF", borderRadius: 12, padding: "10px 12px", display: "flex", alignItems: "center", gap: 8, boxShadow: "0 2px 6px rgba(0,0,0,0.15)", zIndex: 1002 }}>
            <span style={{ fontSize: 14 }}>🔍</span>
            <AddressInput
              value={searchText}
              onChange={(t) => { setSearchText(t); if (!t.trim()) setSearched(null); }}
              onPick={(r) => { setSearchText(r.label); setSearched({ lat: r.lat, lng: r.lng }); setTarget({ center: [r.lat, r.lng], zoom: 15 }); }}
              bias={{ lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1] }}
              limit={5}
              placeholder="Search a place, stadium, beach..."
              containerStyle={{ flex: 1 }}
              inputStyle={{ border: "none", outline: "none", fontSize: 13, color: "#1E2233", width: "100%", background: "transparent" }}
            />
          </div>
          <button
            aria-label="Go to my location"
            onClick={() => { if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => setTarget({ center: [p.coords.latitude, p.coords.longitude], zoom: 14 })); }}
            style={{ position: "absolute", top: 74, left: 10, zIndex: 1001, width: 40, height: 40, borderRadius: 8, border: "none", background: "#FFFFFF", boxShadow: "0 2px 6px rgba(0,0,0,0.2)", fontSize: 16, cursor: "pointer", padding: 0 }}
          >📍</button>
          <div style={{ position: "absolute", top: 74, right: 10, zIndex: 1001, display: "flex", flexDirection: "column", gap: 6 }}>
            <button aria-label="Zoom in" onClick={() => mapObj && mapObj.zoomIn()} style={{ width: 40, height: 40, borderRadius: 8, border: "none", background: "#FFFFFF", boxShadow: "0 2px 6px rgba(0,0,0,0.2)", fontSize: 20, fontWeight: 700, color: "#1E2233", cursor: "pointer", padding: 0 }}>+</button>
            <button aria-label="Zoom out" onClick={() => mapObj && mapObj.zoomOut()} style={{ width: 40, height: 40, borderRadius: 8, border: "none", background: "#FFFFFF", boxShadow: "0 2px 6px rgba(0,0,0,0.2)", fontSize: 20, fontWeight: 700, color: "#1E2233", cursor: "pointer", padding: 0 }}>−</button>
            <button
              onClick={() => setMapView(mapView === "map" ? "satellite" : "map")}
              aria-label={mapView === "map" ? "Switch to satellite view" : "Switch to map view"}
              style={{ width: 40, height: 40, borderRadius: 8, border: "none", background: "#FFFFFF", boxShadow: "0 2px 6px rgba(0,0,0,0.2)", fontSize: 18, cursor: "pointer", padding: 0 }}
            >{mapView === "map" ? "🛰" : "🗺"}</button>
          </div>

          {picked && (
            <div style={{ position: "absolute", top: 74, left: 58, right: 58, zIndex: 1003, background: "#FFFFFF", borderRadius: 14, padding: 12, boxShadow: "0 4px 12px rgba(0,0,0,.2)", color: "#000000" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{picked.name}</div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: lotTextColor(picked) }}>{noCount(picked) ? <span style={{ whiteSpace: "pre-line", color: "#334155" }}>{noCountText(picked).replace("Offline Since ", "Offline\nSince ")}</span> : picked.open_spots ? picked.open_spots + " Of " + picked.total_spots + " Spots Open" : "Full Right Now"}{picked.price ? <span style={{ color: "#000000" }}>{" · $" + picked.price + "/Hour"}</span> : null}</div>
                </div>
                <button onClick={() => setPicked(null)} aria-label="Close" style={{ minWidth: 44, minHeight: 44, border: "none", background: "#E5E7EB", borderRadius: 22, fontSize: 18, cursor: "pointer", color: "#000000" }}>✕</button>
              </div>
              {<button type="button" onClick={() => setMapLot(picked)} style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", marginTop: 8, minHeight: 44, borderRadius: 10, border: "none", background: "#16A34A", color: "#FFFFFF", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>See Live Lot Map</button>}
              <a href={directionsUrl(picked.latitude, picked.longitude)} target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", justifyContent: "center", marginTop: 8, minHeight: 44, borderRadius: 10, background: "#3B6FE0", color: "#FFFFFF", fontWeight: 800, fontSize: 14, textDecoration: "none" }}>Get Directions</a>
            </div>
          )}

          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 1000, height: open ? "62%" : 250, transition: "height .25s ease", background: "#FFFFFF", borderRadius: "22px 22px 0 0", boxShadow: "0 -6px 18px rgba(0,0,0,.2)", padding: "0 12px", display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
            <button onClick={() => setOpen(!open)} aria-label={open ? "Show Less" : "Show more lots"} style={{ background: "none", border: "none", padding: "10px 0 8px", minHeight: 44, cursor: "pointer", textAlign: "left", color: "#000000" }}>
              <div style={{ width: 44, height: 5, borderRadius: 3, background: "#6B7280", margin: "0 auto 10px" }} />
              <div style={{ fontWeight: 800, fontSize: 16, textDecoration: "underline" }}>
                {loading ? "Loading Lots..." : sorted.length + (sorted.length === 1 ? " Live Spot Near You" : " Live Spots Near You")}
              </div>
              {usingSamples && <div style={{ fontSize: 12, fontWeight: 700, color: "#A85A00", marginTop: 4 }}>Sample Lots — Only You (Admin) Can See These</div>}
            </button>
            <div style={{ flex: 1, overflowY: "auto", paddingBottom: 12 }}>
              {!loading && sorted.length === 0 && <div style={{ color: "#000000", fontWeight: 700, fontSize: 14, textAlign: "center", marginTop: 16 }}>No Live Spots Or Lots Near You Yet. Check Back Soon.</div>}
              {sorted.map((lot) => (
                <button key={lot.id} onClick={() => openLot(lot)} style={{ width: "100%", display: "flex", alignItems: "center", background: noCount(lot) ? "#CBD5E1" : "#FFFFFF", border: "1.5px solid #D5DCE8", borderRadius: 14, padding: "10px 12px", marginBottom: 8, minHeight: 62, cursor: "pointer", textAlign: "left", color: "#000000" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{lot.name}</div>
                    <div style={{ fontWeight: 600, fontSize: 12.5, marginTop: 1 }}>
                      {lot.distance != null ? lot.distance + " Mi" : ""}{lot.distance != null && lot.price ? " · " : ""}{lot.price ? "$" + lot.price + "/Hour" : ""}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 11, marginTop: 2 }}>{noCount(lot) ? noCountText(lot) : (lot.count_source === "camera" ? "Live Camera · " : "") + agoText(lot.updated_at)}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: noCount(lot) ? 17 : 20, fontWeight: 900, color: lotTextColor(lot), lineHeight: 1 }}>{noCount(lot) ? (lot.count_source === "dark" ? "Dark" : "Offline") : lot.open_spots ? lot.open_spots : "Full"}</div>
                    <div style={{ fontSize: 11, fontWeight: 800 }}>{!noCount(lot) && lot.open_spots ? "Open" : ""}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
