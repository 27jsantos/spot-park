import React, { useState, useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, Tooltip, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { fetchPlaces } from "./places";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import SpaceDetail from "./SpaceDetail";
import { unreadSummary, loadHostReviews, requestCounts, newDemoRequests, onUnreadChange } from "./unread";
import { popUp } from "./popups";
import AddressInput from "./AddressInput";
import VehicleProfile from "./VehicleProfile";
import Login from "./Login";
import OwnerDesk from "./OwnerDesk";
import Landing from "./Landing";
import AddSpace from "./AddSpace";
import HostDashboard from "./HostDashboard";
import MyReservations from "./MyReservations";
import Notifications from "./Notifications";
import LiveParking from "./LiveParking";
import { useNames, saveMyName, ensureMyProfile } from "./names";
import AdminDashboard from "./AdminDashboard";
import PhotoCarousel from "./PhotoCarousel";
import PrivacyPolicy from "./PrivacyPolicy";
import TermsOfService from "./TermsOfService";
import { supabase, cameFromReset, badEmailLink } from "./supabaseClient";

const ADMIN_USER_ID = "95827d6e-d632-4807-bb8e-90c693998120";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const redPin = L.divIcon({
  className: "",
  html: '<svg width="30" height="42" viewBox="0 0 30 42" xmlns="http://www.w3.org/2000/svg"><path d="M15 1C7.3 1 1 7.2 1 14.8 1 25 15 41 15 41s14-16 14-26.2C29 7.2 22.7 1 15 1z" fill="#FF3B30" stroke="#B3261E" stroke-width="1.5"/><circle cx="15" cy="14.5" r="5.5" fill="#FFFFFF" opacity="0.9"/></svg>',
  iconSize: [30, 42],
  iconAnchor: [15, 41],
  popupAnchor: [0, -38],
});

const purplePin = L.divIcon({
  className: "",
  html: '<svg width="30" height="42" viewBox="0 0 30 42" xmlns="http://www.w3.org/2000/svg"><path d="M15 1C7.3 1 1 7.2 1 14.8 1 25 15 41 15 41s14-16 14-26.2C29 7.2 22.7 1 15 1z" fill="#7C4DD6" stroke="#4B2A94" stroke-width="1.5"/><circle cx="15" cy="14.5" r="5" fill="#FFFFFF"/></svg>',
  iconSize: [30, 42],
  iconAnchor: [15, 41],
  popupAnchor: [0, -38],
});

const greenPin = L.divIcon({
  className: "",
  html: '<svg width="30" height="42" viewBox="0 0 30 42" xmlns="http://www.w3.org/2000/svg"><path d="M15 1C7.3 1 1 7.2 1 14.8 1 25 15 41 15 41s14-16 14-26.2C29 7.2 22.7 1 15 1z" fill="#1E8E3E" stroke="#146C2E" stroke-width="1.5"/><circle cx="15" cy="14.5" r="5" fill="#FFFFFF"/></svg>',
  iconSize: [30, 42],
  iconAnchor: [15, 41],
  popupAnchor: [0, -38],
});

const blueDot = L.divIcon({
  className: "",
  html: '<div style="width:16px;height:16px;border-radius:50%;background:#007AFF;border:3px solid #FFFFFF;box-shadow:0 0 0 2px rgba(0,122,255,0.35)"></div>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

const DEFAULT_VEHICLE = { id: "suv", label: "SUV", width: 6.5, length: 16.8 };
const DEFAULT_CENTER = [40.6546, -73.5594];

const directionsUrl = (lat, lng) => (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "https://maps.apple.com/?dirflg=d&daddr=" : "https://www.google.com/maps/dir/?api=1&destination=") + lat + "," + lng;
const dirLinkStyle = { display: "inline-block", marginTop: 6, padding: "6px 12px", borderRadius: 14, background: "#B45309", color: "#FFFFFF", fontWeight: 700, fontSize: 12, textDecoration: "none" };
function distanceMiles(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function fitStatus(space, vehicle) {
  const wClear = space.width - vehicle.width;
  const lClear = space.length - vehicle.length;
  if (wClear < 0.5 || lClear < 1) return "bad";
  if (wClear < 1.5 || lClear < 2.5) return "tight";
  return "good";
}

// Fit badge on listing cards (on the navy card / dark photo badge).
const FIT_BADGE = {
  good: { label: "Fits Your", mark: "✓", short: "Fits ✓", color: "#6EE7A0" },
  tight: { label: "Tight For Your", mark: "", short: "Tight", color: "#FCD34D" },
  bad: { label: "Too Small For Your", mark: "", short: "Too Small", color: "#FCA5A5" },
};

const FIT_COPY = {
  good: { label: "Fits Your", ring: "#639922", bg: "#EAF3DE", text: "#3B6D11" },
  tight: { label: "Tight Fit For Your", ring: "#EF9F27", bg: "#FAEEDA", text: "#854F0B" },
  bad: { label: "Not Recommended For Your", ring: "#C93432", bg: "#FCEBEB", text: "#791F1F" },
};

function FitDiagram({ status }) {
  const c = FIT_COPY[status];
  return (
    <svg width="40" height="52" viewBox="0 0 40 52" style={{ flexShrink: 0 }}>
      <rect x="1" y="1" width="38" height="50" rx="3" fill="none" stroke={c.ring} strokeWidth="2" />
      <rect x="9" y="9" width="22" height="34" rx="6" fill={c.ring} opacity="0.85" />
      <rect x="11.5" y="13" width="17" height="9" rx="2" fill="#FFFFFF" opacity="0.5" />
    </svg>
  );
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const trainIconFor = (name, zoom) => {
  const big = zoom >= 15;
  const d = big ? 22 : 16;
  const label = big ? `<div style="margin-top:2px;background:#FFD60A;color:#000;font-weight:800;font-size:10px;padding:1px 5px;border-radius:5px;max-width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 4px rgba(0,0,0,0.4)">${esc(name)}</div>` : "";
  const html = `<div style="display:flex;flex-direction:column;align-items:center;width:110px;margin-left:${-(55 - d / 2)}px"><div style="font-size:${big ? 11 : 8}px;background:#1D4ED8;border:3px solid #FFD60A;border-radius:50%;width:${d}px;height:${d}px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.5)">🚆</div>${label}</div>`;
  return L.divIcon({ className: "", html, iconSize: [d, big ? 46 : d], iconAnchor: [d / 2, d / 2] });
};

const landmarkIcon = L.divIcon({ className: "", html: `<div style="font-size:16px;background:#F97316;border:3px solid #FFFFFF;border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.55)">⭐</div>`, iconSize: [32, 32], iconAnchor: [16, 16] });

function PlacesLayer({ onStatus }) {
  const map = useMap();
  const [places, setPlaces] = useState([]);
  const [zoomedOut, setZoomedOut] = useState(false);
  const [zoom, setZoom] = useState(map.getZoom());

  async function refresh() {
    const b = map.getBounds();
    onStatus("…");
    const list = await fetchPlaces(b.getSouth(), b.getWest(), b.getNorth(), b.getEast(), (part) => { setPlaces(part); onStatus(String(part.length)); });
    if (list === null) { setZoomedOut(true); setPlaces([]); onStatus("zoom in"); }
    else if (list === "error") { setZoomedOut(false); setPlaces([]); onStatus("can't load"); }
    else { setZoomedOut(false); setPlaces(list); onStatus(String(list.length)); }
  }

  useEffect(() => {
    const t = setTimeout(refresh, 400);
    return () => clearTimeout(t);
  }, []);

  useMapEvents({
    zoomend: () => setZoom(map.getZoom()),
    moveend: () => {
      clearTimeout(window.__placesTimer);
      window.__placesTimer = setTimeout(refresh, 700);
    },
  });

  return (
    <>
      {places.map((p) => (
        <Marker key={p.id} position={[p.lat, p.lng]} icon={p.kind === "train" ? trainIconFor(p.name, zoom) : landmarkIcon}>
          <Popup>
            <strong>{p.name}</strong><br />{p.kind === "train" ? "Train Station" : "Landmark"}<br />
            <a href={directionsUrl(p.lat, p.lng)} target="_blank" rel="noopener noreferrer" style={dirLinkStyle}>🧭 Directions</a>
          </Popup>
        </Marker>
      ))}
      {zoomedOut && (
        <div style={{ position: "absolute", top: 70, left: 16, background: "rgba(255,255,255,0.92)", borderRadius: 8, padding: "4px 10px", fontSize: 11, fontWeight: 700, color: "#000000", zIndex: 1000 }}>
          Zoom In To See Train Stations
        </div>
      )}
    </>
  );
}

function RecenterMap({ center }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom());
  }, [center]);
  return null;
}

// Pop-up words. No names or prices, because anyone near the screen can read them.
const POPUPS = {
  msg: ["New Message", "Open Park Aura to read it."],
  req: ["New Booking Request", "A driver is waiting for your answer."],
  pay: ["Request Approved", "Pay in Park Aura to finish your booking."],
  paid: ["New Paid Booking", "A driver booked and paid for your space."],
  no: ["Request Declined", "The host can't take this booking."],
  demo: ["New Demo Request", "Someone wants to see the lot software."],
};

export default function App() {
  const [user, setUser] = useState(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [myName, setMyName] = useState("");
  const myNames = useNames([user && user.id]);
  const shownName = myName || (user && myNames[user.id]) || (user && user.user_metadata && user.user_metadata.first_name) || "";
  const [checkingSession, setCheckingSession] = useState(true);
  const [showLanding, setShowLanding] = useState(() => window.location.hash !== "#login" && !badEmailLink);
  const [pickingPassword, setPickingPassword] = useState(cameFromReset);
  // Which side opens after login: "owner" (My Lots) or "driver" (the map). Remembered on this computer.
  const [loginSide, setLoginSide] = useState("owner");
  const [side, setSideState] = useState(() => {
    if (window.location.hash.startsWith("#owner/")) return "owner"; // an owner page address always opens the owner side
    try { return localStorage.getItem("park_aura_side") === "owner" ? "owner" : "driver"; } catch { return "driver"; }
  });
  function setSide(next) {
    setSideState(next);
    try { localStorage.setItem("park_aura_side", next); } catch { /* ignore */ }
  }
  function handleLoggedIn(u, next) {
    setPickingPassword(false);
    setSide(next);
    setUser(u);
    ensureMyProfile(u);
    if (u.user_metadata?.vehicle) setVehicle(u.user_metadata.vehicle);
    window.scrollTo(0, 0);
  }
  const logOut = () => supabase.auth.signOut().then(() => setUser(null));
  const [vehicle, setVehicle] = useState(DEFAULT_VEHICLE);
  const [selectedSpace, setSelectedSpace] = useState(null);
  const [bookAgain, setBookAgain] = useState(null);
  const [editingVehicle, setEditingVehicle] = useState(false);
  const [addingSpace, setAddingSpace] = useState(false);
  // Coming back from the billing page (Stripe) opens the Host Dashboard so Billing And Team shows again.
  const [viewingDashboard, setViewingDashboard] = useState(() => window.location.hash.startsWith("#billing"));
  const [dashSide, setDashSide] = useState(() => {
    try { const v = localStorage.getItem("park_aura_dash_side"); return v === "host" ? "host" : "customer"; } catch { return "customer"; }
  });
  function openDash(side) {
    setDashSide(side);
    try { localStorage.setItem("park_aura_dash_side", side); } catch { /* ignore */ }
    setViewingDashboard(side === "host");
    setViewingReservations(side === "customer");
  }
  const [viewingReservations, setViewingReservations] = useState(false);
  const [viewingNotifications, setViewingNotifications] = useState(false);
  const [viewingLive, setViewingLive] = useState(false);
  const [newHost, setNewHost] = useState(0);
  const [newDriver, setNewDriver] = useState(0);
  const [newReviews, setNewReviews] = useState(0);
  const [newRequests, setNewRequests] = useState(0);
  const [toPay, setToPay] = useState(0);
  const [newPaid, setNewPaid] = useState(0);
  const [newDeclined, setNewDeclined] = useState(0);
  const [newDemos, setNewDemos] = useState(0);
  const allNew = newHost + newDriver + newRequests + toPay + newPaid + newDeclined + newDemos; // the number on the bell
  const lastCounts = useRef(null); // { id, counts }: a pop-up only for what went up since the last look

  useEffect(() => {
    if (!user) return;
    let alive = true;
    async function check() {
      const s = await unreadSummary(user.id);
      const rv = await loadHostReviews(user.id);
      const rc = await requestCounts(user.id);
      const demos = user.id === ADMIN_USER_ID ? (await newDemoRequests(user.id)).length : 0;
      if (alive) { setNewHost(s.host); setNewDriver(s.driver); setNewReviews(rv.newCount); setNewRequests(rc.requests); setToPay(rc.toPay); setNewPaid(rc.news.paid); setNewDeclined(rc.news.declined); setNewDemos(demos); }
      if (!alive) return;
      const counts = { msg: s.host + s.driver, req: rc.requests, pay: rc.toPay, paid: rc.news.paid, no: rc.news.declined, demo: demos };
      const old = lastCounts.current?.id === user.id ? lastCounts.current.counts : null;
      lastCounts.current = { id: user.id, counts };
      if (old) Object.keys(POPUPS).forEach((k) => { if (counts[k] > old[k]) popUp(POPUPS[k][0], POPUPS[k][1], `${k}:${counts[k]}`); });
    }
    check();
    const t = setInterval(check, 8000);
    const off = onUnreadChange(check);
    return () => { alive = false; clearInterval(t); off(); };
  }, [user, viewingDashboard, viewingReservations, viewingNotifications]);
  const [viewingAdmin, setViewingAdmin] = useState(false);
  const [viewingPrivacy, setViewingPrivacy] = useState(false);
  const [viewingTerms, setViewingTerms] = useState(false);
  const [spaces, setSpaces] = useState([]);
  const [myPins, setMyPins] = useState([]);
  const [loadError, setLoadError] = useState(false);
  const [ratings, setRatings] = useState({});
  const [loading, setLoading] = useState(true);
  const [showEmptyHint, setShowEmptyHint] = useState(true);
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => setShowEmptyHint(false), 5000);
    return () => clearTimeout(t);
  }, [loading]);
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [searchText, setSearchText] = useState("");
  const [searchedPlace, setSearchedPlace] = useState(null);
  const [mapView, setMapView] = useState("street");
  const [showPlaces, setShowPlaces] = useState(true);
  const [placesStatus, setPlacesStatus] = useState("");
  const [userPos, setUserPos] = useState(null);
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserPos([pos.coords.latitude, pos.coords.longitude]),
      () => {}
    );
  }, []);

  async function handleSearch(e) {
    e.preventDefault();
    if (!searchText.trim()) return;
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchText)}`);
    const results = await res.json();
    if (results.length > 0) {
      setMapCenter([parseFloat(results[0].lat), parseFloat(results[0].lon)]);
      setSearchedPlace({ lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon), label: searchText });
    } else {
      alert("Couldn't find that address.");
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const sessionUser = data.session ? data.session.user : null;
      setUser(sessionUser);
      if (sessionUser) ensureMyProfile(sessionUser);
      if (sessionUser?.user_metadata?.vehicle) {
        setVehicle(sessionUser.user_metadata.vehicle);
      }
      setCheckingSession(false);
    });
  }, []);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setMapCenter([pos.coords.latitude, pos.coords.longitude]),
        () => {}
      );
    }
  }, []);

  async function loadSpaces() {
    setLoading(true);
    const { data, error } = await supabase.from("spaces").select("*");
    if (error) { console.error("Error loading spaces:", error); setLoadError(true); }
    else {
      setLoadError(false);
      const { data: { user: meUser } } = await supabase.auth.getUser();
      const me = meUser ? meUser.id : null;
      const { data: blockRows } = await supabase.from("blocks").select("blocked_id");
      const { data: msgBlockRows } = me ? await supabase.from("blocked_users").select("blocked_id").eq("blocker_id", me) : { data: [] };
      const blocked = new Set([...(blockRows || []), ...(msgBlockRows || [])].map((b) => b.blocked_id));
      setSpaces((data || []).filter((sp) => !sp.paused && !blocked.has(sp.owner_id) && sp.owner_id !== me));
      setMyPins((data || []).filter((sp) => me && sp.owner_id === me && sp.latitude && sp.longitude));
    }

    const { data: reviewData, error: reviewError } = await supabase.from("reviews").select("space_id, rating");
    if (!reviewError && reviewData) {
      const grouped = {};
      reviewData.forEach((r) => {
        if (!grouped[r.space_id]) grouped[r.space_id] = [];
        grouped[r.space_id].push(r.rating);
      });
      const averages = {};
      Object.keys(grouped).forEach((spaceId) => {
        const nums = grouped[spaceId];
        averages[spaceId] = {
          avg: (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1),
          count: nums.length,
        };
      });
      setRatings(averages);
    }

    setLoading(false);
  }

  useEffect(() => {
    if (user) loadSpaces();
  }, [user]);

  async function handleDeleteAccount() {
    const sure = window.confirm(
      "Delete your account?\n\nThis permanently deletes your account, your listed spaces, reservations, reviews and messages. This can't be undone."
    );
    if (!sure) return;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        "https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/delete-account",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
        }
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        alert("Couldn't delete account: " + (data.error || "Please try again."));
        return;
      }
      alert("Your account and data have been deleted.");
      await supabase.auth.signOut();
      setUser(null);
    } catch (err) {
      alert("Error: " + err.message);
    }
  }

  if (checkingSession) return null;
  if (user && pickingPassword) return <Login key="newpass" startSide={side} startMode="newpass" onLoggedIn={handleLoggedIn} />;
  if (!user && showLanding) return <Landing onLogIn={(next) => { setLoginSide(next); setShowLanding(false); window.scrollTo(0, 0); }} />;
  if (!user) return <Login startSide={loginSide} startMode={badEmailLink ? "reset" : "login"} onBack={() => setShowLanding(true)} onRemember={setSide} onLoggedIn={handleLoggedIn} />;

  const addPage = addingSpace && (
    <AddSpace
      initialKind={addingSpace === "lot" ? "lot" : "space"}
      onBack={() => setAddingSpace(false)}
      onSaved={() => {
        setAddingSpace(false);
        loadSpaces();
      }}
    />
  );
  // These open from the bell on either side. Leaving them for a booking or a space goes to the driver side.
  const toDriver = () => { setViewingNotifications(false); if (side === "owner") { window.history.replaceState(null, "", window.location.pathname); setSide("driver"); } };
  const isAdminUser = user.id === ADMIN_USER_ID;
  if (viewingNotifications && !addingSpace) return <Notifications onBack={() => setViewingNotifications(false)} onOpenReservations={() => { toDriver(); openDash("customer"); }} onOpenHost={() => { toDriver(); openDash("host"); }} onOpenSpace={(sp) => { toDriver(); setSelectedSpace(sp); }} onOpenAdmin={isAdminUser ? () => { setViewingNotifications(false); setViewingAdmin(true); } : undefined} />;
  if (viewingAdmin && side === "owner") return <AdminDashboard onBack={() => setViewingAdmin(false)} onOpenSpace={(sp) => { toDriver(); setSelectedSpace(sp); }} />;
  const openNews = () => { setAddingSpace(false); setViewingNotifications(true); window.scrollTo(0, 0); };
  const many = (n, one, more) => (n === 1 ? `New ${one}` : `${n} New ${more}`);
  const news = [
    { key: "demo", count: newDemos, title: many(newDemos, "Demo Request", "Demo Requests"), text: "From the front page.", open: () => { setAddingSpace(false); setViewingAdmin(true); window.scrollTo(0, 0); } },
    { key: "msg", count: newHost + newDriver, title: many(newHost + newDriver, "Message", "Messages"), text: "Open to read and answer." },
    { key: "req", count: newRequests, title: many(newRequests, "Booking Request", "Booking Requests"), text: "Waiting for your answer." },
    { key: "paid", count: newPaid, title: many(newPaid, "Paid Booking", "Paid Bookings"), text: "For your parking spaces." },
    { key: "pay", count: toPay, title: toPay === 1 ? "Payment Needed" : `${toPay} Payments Needed`, text: "Your request was approved." },
    { key: "no", count: newDeclined, title: newDeclined === 1 ? "Request Declined" : `${newDeclined} Requests Declined`, text: "The host can't take this booking." },
  ].filter((x) => x.count > 0).map((x) => ({ open: openNews, ...x }));

  if (side === "owner") return (
    <OwnerDesk
      user={user}
      name={shownName}
      adding={addPage}
      onAddLot={() => { setAddingSpace("lot"); window.scrollTo(0, 0); }}
      onStopAdding={() => setAddingSpace(false)}
      news={news}
      onDriverSide={() => { setAddingSpace(false); setViewingDashboard(false); setSide("driver"); window.scrollTo(0, 0); }}
      onLogOut={() => { setAddingSpace(false); logOut(); }}
    />
  );
  if (addPage) return addPage;

  if (viewingDashboard) return <HostDashboard onBack={() => setViewingDashboard(false)} onSwitch={() => openDash("customer")} onAddSpace={() => { setViewingDashboard(false); setAddingSpace(true); }} />;
  if (viewingReservations) return <MyReservations onBack={() => setViewingReservations(false)} onSwitch={() => openDash("host")} onBookAgain={(sp, hrs) => { setBookAgain({ hours: hrs }); setViewingReservations(false); setSelectedSpace(sp); }} />;
  if (viewingPrivacy) return <PrivacyPolicy onBack={() => setViewingPrivacy(false)} />;
  if (viewingTerms) return <TermsOfService onBack={() => setViewingTerms(false)} />;

  if (editingVehicle) {
    return (
      <VehicleProfile
        onBack={() => setEditingVehicle(false)}
        onSave={(v) => {
          setVehicle(v);
          setEditingVehicle(false);
        }}
      />
    );
  }

  if (selectedSpace) {
    return (
      <SpaceDetail
        space={selectedSpace}
        vehicle={vehicle}
        onBack={() => { const back = !!bookAgain; setSelectedSpace(null); setBookAgain(null); if (back) setViewingReservations(true); }}
        ratingInfo={ratings[selectedSpace.id]}
        prefillHours={bookAgain && bookAgain.hours}
        jumpToBook={!!bookAgain}
      />
    );
  }

  if (viewingLive) return <LiveParking onBack={() => setViewingLive(false)} onListLot={() => setAddingSpace("lot")} isAdmin={user.id === ADMIN_USER_ID} />;
  if (viewingAdmin) return <AdminDashboard onBack={() => setViewingAdmin(false)} onOpenSpace={setSelectedSpace} />;

  function goToMyLocation() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(p);
        setMapCenter(p);
      },
      () => alert("Could not get your location. Check that location access is allowed for this site.")
    );
  }

  const visibleSpaces = spaces
    .map((sp) => ({ ...sp, distance: userPos && sp.latitude && sp.longitude ? Math.round(distanceMiles(userPos[0], userPos[1], sp.latitude, sp.longitude) * 10) / 10 : null }))
    .sort((a, b) => (a.distance == null ? 1 : b.distance == null ? -1 : a.distance - b.distance));
  const spacesWithLocation = visibleSpaces.filter((s) => s.latitude && s.longitude);
  const isAdmin = user.id === ADMIN_USER_ID;

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, overflow: "hidden", height: "fit-content" }}>

        <div style={{ height: 310, position: "relative", borderRadius: 20, overflow: "hidden", margin: 12 }}>
          <style>{".leaflet-bottom.leaflet-right{bottom:52px}"}</style>
          <MapContainer center={mapCenter} zoom={13} zoomControl={false} style={{ height: "100%", width: "100%" }}>
            {mapView === "street" ? (
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
            ) : (
              <>
                <TileLayer
                  attribution="Tiles &copy; Esri"
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                />
                <TileLayer
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}"
                />
                <TileLayer
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                />
              </>
            )}
            <ZoomControl position="bottomright" />
            <RecenterMap center={mapCenter} />
            {showPlaces && <PlacesLayer onStatus={setPlacesStatus} />}
            {userPos && <Marker position={userPos} icon={blueDot} />}
            {searchedPlace && (
              <Marker position={[searchedPlace.lat, searchedPlace.lng]} icon={purplePin} zIndexOffset={1000}>
                <Tooltip permanent direction="top" offset={[0, -38]}>{searchedPlace.label}</Tooltip>
              </Marker>
            )}
            {myPins.map((s) => (
              <Marker key={"mine-" + s.id} position={[s.latitude, s.longitude]} icon={greenPin}>
                <Popup><strong>{s.name}</strong><br />Your Listing · ${s.price}/hr</Popup>
              </Marker>
            ))}
            {spacesWithLocation.map((s) => (
              <Marker key={s.id} position={[s.latitude, s.longitude]} icon={redPin}>
                <Popup>
                  <strong>{s.name}</strong><br />${s.price}/hr<br />
                  <a href={directionsUrl(s.latitude, s.longitude)} target="_blank" rel="noopener noreferrer" style={dirLinkStyle}>🧭 Directions</a>{" "}
                  <button onClick={() => setSelectedSpace(s)} style={{ marginTop: 6, padding: "6px 12px", minHeight: 0, borderRadius: 14, border: "none", background: "#1E3A8A", color: "#FFFFFF", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>View Listing</button>
                </Popup>
              </Marker>
            ))}
          </MapContainer>

          <form
            onSubmit={handleSearch}
            style={{ position: "absolute", top: 16, left: 16, right: 16, background: "#FFFFFF", borderRadius: 12, padding: "10px 12px", display: "flex", alignItems: "center", gap: 8, boxShadow: "0 2px 6px rgba(0,0,0,0.15)", zIndex: 1000 }}
          >
            <span style={{ fontSize: 14 }}>🔍</span>
            <AddressInput
              value={searchText}
              onChange={(t) => { setSearchText(t); if (!t.trim()) setSearchedPlace(null); }}
              onPick={(r) => { setSearchText(r.label); setSearchedPlace({ lat: r.lat, lng: r.lng, label: r.label }); setMapCenter([r.lat, r.lng]); }}
              bias={{ lat: mapCenter[0], lng: mapCenter[1] }}
              limit={6}
              placeholder="Search address, train station, food..."
              containerStyle={{ flex: 1 }}
              inputStyle={{ border: "none", outline: "none", fontSize: 13, color: "#1E2233", width: "100%", background: "transparent" }}
            />
          </form>

          <button
            aria-label="Switch map view" onClick={() => setMapView(mapView === "street" ? "satellite" : "street")}
            style={{ position: "absolute", bottom: 10, right: 10, background: "#FFFFFF", border: "none", borderRadius: 8, padding: 0, width: 40, height: 40, fontSize: 18, fontWeight: 700, color: "#1E2233", cursor: "pointer", boxShadow: "0 2px 6px rgba(0,0,0,0.2)", zIndex: 1000 }}
          >
            {mapView === "street" ? "🛰" : "🗺"}
          </button>

          <button
            onClick={() => setShowPlaces(!showPlaces)}
            aria-label="Show train stations"
            title="Show train stations"
            style={{ position: "absolute", bottom: 10, left: 10, background: showPlaces ? "#FFD60A" : "#FFFFFF", border: "none", borderRadius: 8, padding: "0 10px", height: 40, fontSize: 11, fontWeight: 700, color: "#1E2233", cursor: "pointer" }}
          >
            🚆 Trains {showPlaces ? `On · ${placesStatus}` : "Off"}
          </button>

          <button
            onClick={goToMyLocation}
            title="My location" aria-label="Go to my location"
            style={{ position: "absolute", top: 74, left: 10, background: "#FFFFFF", border: "none", borderRadius: 8, padding: 0, width: 40, height: 40, fontSize: 16, fontWeight: 700, color: "#1E2233", cursor: "pointer", boxShadow: "0 2px 6px rgba(0,0,0,0.2)", zIndex: 1000 }}
          >
            📍
          </button>

          {!loading && spacesWithLocation.length === 0 && myPins.length === 0 && (
            <div role="status" style={{ position: "absolute", bottom: 10, left: 130, right: 64, background: "#FFFFFF", borderRadius: 8, padding: "6px 10px", fontSize: 11, color: "#000000", boxShadow: "0 2px 6px rgba(0,0,0,0.15)", zIndex: 1000, opacity: showEmptyHint ? 1 : 0, transition: "opacity 0.6s ease", pointerEvents: "none", visibility: showEmptyHint ? "visible" : "hidden" }}>
              No spaces near you yet — be the first to list one!
            </div>
          )}
        </div>

        <div style={{ padding: 16, color: "#FFFFFF" }}>
          <div style={{ position: "relative", display: "flex", justifyContent: "center", alignItems: "center", marginBottom: 4 }}>
            <span style={{ fontSize: 32, fontWeight: 700, fontStyle: "italic", fontFamily: "'Playfair Display', serif", textDecoration: "underline" }}>Park Aura</span>
            <button
              onClick={() => setViewingNotifications(true)}
              aria-label={`Notifications${allNew > 0 ? `, ${allNew} new` : ""}`}
              style={{ position: "absolute", right: 0, width: 44, height: 44, borderRadius: 22, background: "#FFFFFF", border: "none", cursor: "pointer", fontSize: 20 }}
            >
              🔔
              {allNew > 0 && (
                <span style={{ position: "absolute", top: -3, right: -3, minWidth: 20, height: 20, borderRadius: 10, background: "#C93432", color: "#FFFFFF", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px", border: "2px solid #0d2c64", boxSizing: "border-box" }}>{allNew}</span>
              )}
            </button>
          </div>

          <div style={{ marginTop: 18 }}>
            {editingName ? (
              <div style={{ display: "flex", gap: 8 }}>
                <input aria-label="Your First Name" autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Your First Name" style={{ flex: 1, minWidth: 0, padding: 10, minHeight: 44, boxSizing: "border-box", border: "none", borderRadius: 8, fontSize: 16 }} />
                <button onClick={async () => { const err = await saveMyName(nameDraft); if (err) alert(err); else { setMyName(nameDraft.trim()); setEditingName(false); } }} style={{ background: "#3B6FE0", color: "#FFFFFF", border: "none", borderRadius: 8, minHeight: 44, padding: "0 14px", fontWeight: 800, cursor: "pointer" }}>Save</button>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ color: "#FFFFFF", fontSize: 20, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shownName ? `Hi, ${shownName} 👋` : "Hi 👋"}</span>
                <button onClick={() => { setNameDraft(shownName || ""); setEditingName(true); }} style={{ background: "transparent", border: "none", color: "#FFFFFF", fontSize: 13, fontWeight: 700, textDecoration: "underline", cursor: "pointer", minHeight: 44, padding: 0, flexShrink: 0 }}>{shownName ? "Edit Name" : "Add Your Name"}</button>
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "8px 0 14px" }}>
            <span style={{ fontSize: 16, color: "#FFFFFF", flex: 1, minWidth: 0, marginRight: 8 }}><span style={{ textDecoration: "underline" }}>Driving:</span> <strong style={{ color: "#FFFFFF" }}>{vehicle.label}</strong></span>
            <button onClick={() => setEditingVehicle(true)} style={{ background: "#FFFFFF", border: "none", color: "#000000", fontWeight: 700, fontSize: 12, padding: "5px 10px", minHeight: 44, borderRadius: 6, cursor: "pointer" }}>
              Edit
            </button>
          </div>

          <button
            onClick={() => setViewingLive(true)}
            style={{ width: "100%", background: "#16A34A", color: "#FFFFFF", fontWeight: 800, border: "none", padding: 11, borderRadius: 10, marginBottom: 8, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
          >
            <span style={{ width: 10, height: 10, borderRadius: 5, background: "#FFFFFF", display: "block" }} />
            Live Parking Spots
          </button>

          {isAdmin && (
            <button
              onClick={() => setViewingAdmin(true)}
              style={{ width: "100%", background: "#D92D20", color: "#FFFFFF", fontWeight: 800, border: "none", padding: 11, borderRadius: 10, marginBottom: 8, fontSize: 14, cursor: "pointer" }}
            >
              ⚙ Admin Dashboard
            </button>
          )}

          <button
            onClick={() => openDash("host")}
            aria-label={`Host Dashboard${newHost + newRequests + newReviews > 0 ? `, ${newHost} new messages, ${newRequests} requests, ${newReviews} reviews` : ""}`}
            style={{ width: "100%", background: "#3B6FE0", color: "#FFFFFF", fontWeight: 800, border: "none", padding: 11, borderRadius: 10, marginBottom: 8, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, boxSizing: "border-box", }}
          >
            Host Dashboard
            {newHost + newRequests + newReviews > 0 && <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#DC2626", color: "#FFFFFF", fontSize: 12, fontWeight: 800, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box" }}>{newHost + newRequests + newReviews}</span>}
          </button>
          <button
            onClick={() => setAddingSpace(true)}
            style={{ width: "100%", background: "#F5C542", color: "#0D2C64", border: "none", padding: 11, borderRadius: 10, marginBottom: 8, fontWeight: 800, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, boxSizing: "border-box", }}
          >
            + List A Space
          </button>
          <button
            onClick={() => openDash("customer")}
            aria-label={`My Reservations${toPay + newDriver > 0 ? `, ${toPay} to pay, ${newDriver} new messages` : ""}`}
            style={{ width: "100%", background: "#D1D5DB", color: "#000000", fontWeight: 800, border: "none", padding: 11, minHeight: 44, boxSizing: "border-box", borderRadius: 10, marginBottom: 20, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
          >
            My Reservations
            {toPay + newDriver > 0 && <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#DC2626", color: "#FFFFFF", fontSize: 12, fontWeight: 800, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box" }}>{toPay + newDriver}</span>}
          </button>
          <div style={{ height: 14 }} />
          {loading && <div style={{ color: "#FFFFFF", fontSize: 13 }}>Loading Spaces...</div>}



          {!loading && visibleSpaces.length === 0 && (
            <div style={{ color: "#FFFFFF", fontWeight: 800, fontSize: 14, textAlign: "center", padding: "20px 0" }}>
              {loadError ? "Couldn't Load Spaces. Check Your Internet And Try Again." : myPins.length > 0 ? "No Other Spaces Here Yet. Your Own Listings Don't Show Here — You Can't Book Your Own Space." : "No Spaces Here Yet."}
              {loadError && <div><button onClick={loadSpaces} style={{ marginTop: 10, padding: "10px 18px", borderRadius: 10, border: "none", fontWeight: 800, cursor: "pointer" }}>Try Again</button></div>}
            </div>
          )}

          {!loading && visibleSpaces.map((s) => {
            // Listing card: price + fit on the photo, Hours / Size / Distance row, gold Reserve button.
            const f = FIT_BADGE[fitStatus(s, vehicle)];
            const ratingInfo = ratings[s.id];
            const daily = s.allow_hourly === false && s.daily_price;
            const box = (label, value, color) => (
              <div style={{ flex: 1, minWidth: 0, background: "rgba(255,255,255,0.12)", borderRadius: 8, padding: "9px 10px", textAlign: "center" }}>
                <div style={{ color: "#E6ECF8", fontSize: 11, fontWeight: 600 }}>{label}</div>
                <div style={{ color: color || "#FFFFFF", fontSize: 14, fontWeight: 800, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</div>
              </div>
            );
            const badge = { position: "absolute", bottom: 10, borderRadius: 8, padding: "5px 9px", fontWeight: 800, pointerEvents: "none", zIndex: 2 };
            return (
              <div key={s.id} role="button" tabIndex={0} onClick={() => setSelectedSpace(s)} onKeyDown={(e) => { if (e.key === "Enter") setSelectedSpace(s); }}
                style={{ background: "#2456B0", border: "2px solid #FFFFFF", borderRadius: 14, marginBottom: 14, cursor: "pointer", overflow: "hidden", color: "#FFFFFF" }}>
                <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#3A63B5", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>
                  {(s.photo_urls && s.photo_urls.length > 0 ? s.photo_urls[0] : s.photo_url) ? <PhotoCarousel urls={s.photo_urls && s.photo_urls.length > 0 ? s.photo_urls : [s.photo_url]} label={"Photo of " + s.name} /> : "Photo Coming Soon"}
                  <div style={{ ...badge, left: 10, background: "#F5B800", color: "#0B2350", fontSize: 14, fontWeight: 900 }}>${daily ? s.daily_price + "/day" : s.price + "/hr"}</div>
                  <div style={{ ...badge, right: 10, background: "rgba(11,35,80,0.88)", color: f.color, fontSize: 12, maxWidth: "58%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.label} {vehicle.label} {f.mark}</div>
                </div>
                <div style={{ padding: 14 }}>
                  <div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 18, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</div>
                    <div style={{ color: "#E6ECF8", fontSize: 13, fontWeight: 700, marginTop: 2 }}>{ratingInfo ? `★ ${ratingInfo.avg} (${ratingInfo.count})` : "★ New"}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
                    {box("Hours", s.hours || "—")}
                    {box("Size", s.width + "×" + s.length + " ft")}
                    {s.distance != null ? box("Distance", s.distance + " mi") : box("Fit", f.short, f.color)}
                  </div>
                  <div style={{ background: "#F5B800", color: "#0B2350", borderRadius: 10, minHeight: 48, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 900 }}>Reserve</div>
                </div>
              </div>
            );
          })}

          <div style={{ textAlign: "center", paddingTop: 8 }}>
            <button
              onClick={handleDeleteAccount}
              style={{ background: "none", border: "none", color: "#FF8A8A", fontSize: 12, textDecoration: "underline", cursor: "pointer" }}
            >
              Delete My Account
            </button>
          </div>

          <div style={{ textAlign: "center", paddingTop: 10, fontSize: 11, color: "#9AA8C4" }}>
            <a href="#" onClick={(e) => { e.preventDefault(); setViewingPrivacy(true); }} style={{ color: "#8FB4FF" }}>Privacy Policy</a>
            {" · "}
            <a href="#" onClick={(e) => { e.preventDefault(); setViewingTerms(true); }} style={{ color: "#8FB4FF" }}>Terms</a>
            {" · "}
            <a href="mailto:parkauraapp@gmail.com?subject=Park%20Aura%20Support" style={{ color: "#8FB4FF" }}>Contact Support</a>
          </div>

          <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 12, paddingTop: 14 }}>
            <button
              onClick={() => { setSide("owner"); window.scrollTo(0, 0); }}
              style={{ background: "#22C55E", border: "none", color: "#06213F", fontSize: 15, fontWeight: 700, minHeight: 44, minWidth: 150, borderRadius: 22, cursor: "pointer" }}
            >
              Lot Owner Side
            </button>
            <button
              onClick={logOut}
              style={{ background: "#FFFFFF", border: "none", color: "#000000", fontSize: 15, fontWeight: 700, minHeight: 44, minWidth: 150, borderRadius: 22, cursor: "pointer" }}
            >
              Log Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}