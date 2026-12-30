import React, { useState } from "react";
import { supabase } from "./supabaseClient";
import AddressInput from "./AddressInput";
import PinPicker from "./PinPicker";
import HoursPicker from "./HoursPicker";
import LotSpots from "./LotSpots";
import { saveLotSpots } from "./lotScan";
import CameraSetup from "./CameraSetup";
import { openAtStart } from "./lotBox";

const inputStyle = { display: "block", width: "100%", padding: "14px 14px", fontSize: 16, textAlign: "left", boxSizing: "border-box", marginTop: 4, border: "1px solid #3B4F73", borderRadius: 10, background: "#FFFFFF", color: "#1E2233" };

export default function AddSpace({ onBack, onSaved, initialKind }) {
  const [pinOpen, setPinOpen] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [dailyPrice, setDailyPrice] = useState("");
  const [hours, setHours] = useState("");
  const [width, setWidth] = useState("");
  const [length, setLength] = useState("");
  const [photoFiles, setPhotoFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [address, setAddress] = useState("");
  const [foundAddress, setFoundAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [kind] = useState(initialKind || "space");
  const [lotSpots, setLotSpots] = useState(null); // { total, typed, spots, photo } from the "How many spots" screen
  const [spotsOpen, setSpotsOpen] = useState(false);
  const [camera, setCamera] = useState(false); // who counts the open spots: the camera, or the host
  const [madeLot, setMadeLot] = useState(null); // saved, now its camera gets linked

  function handlePhotoChange(e) {
    const files = Array.from(e.target.files).slice(0, 5);
    setPhotoFiles(files);
    setPreviews(files.map((f) => URL.createObjectURL(f)));
  }

  async function findAddress() {
    const text = address.trim();
    if (!text) return null;
    setLocating(true);
    setError("");
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(text)}`);
      const results = await res.json();
      setLocating(false);
      if (results.length > 0) {
        const found = { lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon) };
        setLocation(found);
        setFoundAddress(results[0].display_name);
        return found;
      }
      setError("Couldn't find that address. Try adding the city and state.");
      return null;
    } catch (err) {
      setLocating(false);
      setError("Couldn't look up that address. Check your connection and try again.");
      return null;
    }
  }

  function handleUseLocation() {
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setFoundAddress("Your Current Location");
        setLocating(false);
      },
      () => {
        setError("Couldn't get your location. Check that location access is allowed for this site.");
        setLocating(false);
      }
    );
  }

  async function handleLotSubmit() {
    const total = lotSpots ? lotSpots.total : 0;
    if (!name.trim() || !price || !total || total < 1) { setError("Please add the spot or lot name, total spots and price per hour."); return; }
    if (camera && !lotSpots.spots) { setError("For the camera to count, let the AI scan your lot first and confirm the number of spots. Press Total Spots."); return; }
    if (!location && !address.trim()) { setError("Add the address and pick it from the list, or drop a pin on the entrance."); return; }
    setSaving(true);
    setError("");
    let spot = location;
    if (!spot && address.trim()) {
      spot = await findAddress();
      if (!spot) { setSaving(false); return; }
    }
    const { data: { user } } = await supabase.auth.getUser();
    const { data: made, error } = await supabase.from("parking_lots").insert({
      owner_id: user.id,
      name: name.trim(),
      address: address.trim() || null,
      latitude: spot.lat,
      longitude: spot.lng,
      total_spots: total,
      open_spots: openAtStart(lotSpots),
      price: Number(price),
      hours: hours || null,
      update_mode: "manual",
    }).select("id").single();
    if (error) { setSaving(false); setError(error.message); return; }
    if (lotSpots.spots && !(await saveLotSpots(made.id, lotSpots.typed, lotSpots.spots, lotSpots.photo?.ratio, lotSpots.plants))) alert("Your lot is up, but the spots the AI found couldn't be saved. The total is right.");
    setSaving(false);
    if (camera) { setMadeLot({ id: made.id, name: name.trim(), total_spots: total, open_spots: openAtStart(lotSpots) }); return; }
    onSaved();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (kind === "lot") return handleLotSubmit();
    if (!location && !address.trim()) {
      setError("Add an address and pick it from the list, so drivers can find your space and get directions.");
      return;
    }
    setSaving(true);
    setError("");

    let spotLocation = location;
    if (!spotLocation && address.trim()) {
      spotLocation = await findAddress();
      if (!spotLocation) {
        setSaving(false);
        return;
      }
    }

    const { data: { user } } = await supabase.auth.getUser();

    const photo_urls = [];
    for (const file of photoFiles) {
      const fileExt = file.name.split(".").pop();
      const filePath = `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from("space-photos").upload(filePath, file);
      if (uploadError) {
        setError(uploadError.message);
        setSaving(false);
        return;
      }
      const { data: urlData } = supabase.storage.from("space-photos").getPublicUrl(filePath);
      photo_urls.push(urlData.publicUrl);
    }

    const { error } = await supabase.from("spaces").insert({
      name,
      price: Number(price),
      daily_price: dailyPrice ? Number(dailyPrice) : null,
      distance: 0.1,
      hours,
      width: Number(width),
      length: Number(length),
      rating: 5.0,
      owner_id: user.id,
      photo_url: photo_urls[0] || null,
      photo_urls: photo_urls.length > 0 ? photo_urls : null,
      latitude: spotLocation?.lat ?? null,
      longitude: spotLocation?.lng ?? null,
    });

    setSaving(false);
    if (error) {
      setError(error.message);
    } else {
      onSaved();
    }
  }

  if (madeLot) return <CameraSetup lot={madeLot} onDone={onSaved} />;

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, padding: 20, color: "#FFFFFF" }}>
        <button onClick={onBack} style={{ marginBottom: 16, background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 10px", minHeight: 44, color: "#FFFFFF", cursor: "pointer" }}>
          ← Back
        </button>
        <h1 style={{ margin: "14px 0 24px", fontSize: 28, textAlign: "center", color: "#FFFFFF", fontWeight: 800, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", textDecoration: "underline" }}>{kind === "lot" ? "List A Live Spot Or Lot" : "List Your Space"}</h1>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12, textAlign: "center" }}>
          {kind === "space" && (
          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Photos (Up To 5)
            {previews.length > 0 ? (
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", justifyContent: "center" }}>
                {previews.map((p, i) => (
                  <img key={i} src={p} alt={`Preview ${i + 1}`} style={{ width: 96, height: 72, objectFit: "contain", background: "#EEF1F8", borderRadius: 8 }} />
                ))}
              </div>
            ) : (
              <div style={{ ...inputStyle, height: 110, display: "flex", alignItems: "center", justifyContent: "center", color: "#000000" }}>
                No Photos Selected
              </div>
            )}
            <input type="file" accept="image/*" multiple onChange={handlePhotoChange} style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }} />
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, marginTop: 8, borderRadius: 10, background: "#3B6FE0", color: "#FFFFFF", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>{previews.length ? "Change Photos" : "+ Add Photos"}</span>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#E6ECF8", marginTop: 6, lineHeight: 1.3 }}>On a phone you can take a picture with your camera.</div>
          </label>
          )}

          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Address
            <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
              <AddressInput
                value={address}
                onChange={(t) => { setAddress(t); setLocation(null); setFoundAddress(""); }}
                onPick={(r) => { setAddress(r.label); setLocation({ lat: r.lat, lng: r.lng }); setFoundAddress(r.label); }}
                placeholder="123 Oak St, Boston, MA"
                containerStyle={{ flex: 1 }}
                inputStyle={{ ...inputStyle, marginTop: 0 }}
              />
              <button
                type="button"
                onClick={findAddress}
                disabled={locating || !address.trim()}
                style={{ background: "#3B6FE0", color: "#FFFFFF", border: "none", borderRadius: 8, padding: "0 12px", fontWeight: 700, cursor: "pointer" }}
              >
                {locating ? "..." : "Find"}
              </button>
            </div>
            <button
              type="button"
              onClick={handleUseLocation}
              disabled={locating}
              style={{ display: "block", margin: "8px auto 0", background: "none", border: "none", color: "#FFFFFF", textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: 13 }}
            >
              Or Use My Current Location
            </button>
            {location && (
              <div style={{ color: "#86EFAC", marginTop: 6, fontSize: 12 }}>📍 Location set: {foundAddress}</div>
            )}
          </label>

          <div>
            <button
              type="button"
              onClick={() => setPinOpen(true)}
              style={{ display: "block", width: "100%", minHeight: 44, border: "none", borderRadius: 10, background: "#1E8E3E", color: "#FFFFFF", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
            >
              {foundAddress === "Dropped Pin" ? "Move The Pin" : "Drop A Pin On The Map"}
            </button>
            <div style={{ color: "#FFFFFF", fontSize: 12, textAlign: "center", marginTop: 6 }}>{kind === "lot" ? "Put the pin on the entrance" : "Great for big parks, venues and shows"}</div>
          </div>
          {pinOpen && (
            <PinPicker
              start={location}
              onCancel={() => setPinOpen(false)}
              onConfirm={(p) => { setLocation(p); setFoundAddress("Dropped Pin"); setAddress(""); setPinOpen(false); }}
            />
          )}

          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            {kind === "lot" ? "Spot Or Lot Name" : "Space Name"}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "lot" ? "Jones Beach Field 6" : "Driveway on Oak St"} required style={inputStyle} />
          </label>

          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Price Per Hour ($)
            <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="6" required style={inputStyle} />
          </label>

          {kind === "lot" && (
            <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
              Total Spots
              <button type="button" onClick={() => setSpotsOpen(true)} style={{ ...inputStyle, textAlign: "center", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>{lotSpots ? `✓ ${lotSpots.total} ${lotSpots.total === 1 ? "Spot" : "Spots"}  •  Change` : camera ? "Scan My Lot" : "Type It In Or Let AI Scan"}</button>
            </div>
          )}

          {kind === "space" && (
          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Price Per Day For Long-Term Stays ($) — Optional
            <input type="number" value={dailyPrice} onChange={(e) => setDailyPrice(e.target.value)} placeholder="20" style={inputStyle} />
          </label>
          )}

          <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Available Hours
            <HoursPicker value={hours} onChange={setHours} />
          </div>
          <div style={{ marginTop: -12 }} />

          {kind === "space" && (
          <>
          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Width (Feet)
            <input type="number" step="0.1" value={width} onChange={(e) => setWidth(e.target.value)} placeholder="9.0" required style={inputStyle} />
          </label>

          <label style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
            Length (Feet)
            <input type="number" step="0.1" value={length} onChange={(e) => setLength(e.target.value)} placeholder="20.0" required style={inputStyle} />
          </label>
          </>
          )}

          {kind === "lot" && (
            <div style={{ fontSize: 13, fontWeight: 700, color: "#FFFFFF" }}>
              How Will Open Spots Update?
              <div role="radiogroup" aria-label="How will open spots update?" style={{ display: "grid", gap: 8, marginTop: 6 }}>
                {[[false, "✋ I'll Update It Myself"], [true, "📷 Camera Counts For Me"]].map(([way, label]) => (
                  <button key={label} type="button" role="radio" aria-checked={camera === way} onClick={() => setCamera(way)}
                    style={{ background: camera === way ? "#FFD60A" : "#FFFFFF", color: "#000000", border: "none", borderRadius: 10, minHeight: 48, padding: "0 12px", fontSize: 15, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>{label}{camera === way ? "  ✓" : ""}</button>
                ))}
              </div>
              {camera && <div style={{ marginTop: 8, fontWeight: 600, lineHeight: 1.4 }}>The AI scans your lot and you confirm the number of spots. Then you link your camera.</div>}
            </div>
          )}

          {error && <div style={{ color: "#FCA5A5", fontSize: 13 }}>{error}</div>}

          <button
            type="submit"
            disabled={saving}
            style={{ background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 12, borderRadius: 8, fontWeight: 700, cursor: "pointer", marginTop: 8 }}
          >
            {saving ? "Saving..." : kind === "lot" ? (camera ? "List It And Link My Camera" : "List It Live") : "List This Space"}
          </button>
        </form>
        {spotsOpen && <LotSpots start={lotSpots} onBack={() => setSpotsOpen(false)} onDone={(r) => { setLotSpots(r); setSpotsOpen(false); }} />}
      </div>
    </div>
  );
}
