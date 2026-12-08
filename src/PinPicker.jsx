import React, { useState, useEffect } from "react";
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

const pinIcon = new L.Icon({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

function ClickCatcher({ onPick }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function Recenter({ center, zoom }) {
  const map = useMap();
  useEffect(() => { map.setView(center, zoom); }, [center[0], center[1]]);
  return null;
}

export default function PinPicker({ start, onCancel, onConfirm }) {
  const [pin, setPin] = useState(start || null);
  const [center, setCenter] = useState(start ? [start.lat, start.lng] : [40.6546, -73.9494]);
  const [satellite, setSatellite] = useState(false);

  useEffect(() => {
    if (start || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => setCenter([pos.coords.latitude, pos.coords.longitude]), () => {});
  }, []);

  const btn = { minHeight: 44, borderRadius: 8, border: "none", padding: "0 14px", fontWeight: 700, fontSize: 14, cursor: "pointer", color: "#FFFFFF", background: "#3B4F73" };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 3000, background: "#0D2C64", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", padding: 10 }}>
        <button type="button" onClick={onCancel} style={btn}>← Cancel</button>
        <button type="button" onClick={() => setSatellite(!satellite)} style={btn}>{satellite ? "Map View" : "Satellite View"}</button>
      </div>
      <div style={{ background: "#FFFFFF", margin: "0 10px 8px", borderRadius: 12, padding: "10px 0", textAlign: "center", color: "#000000", fontWeight: 700, fontSize: 14 }}>
        {pin ? "Drag the pin or click the map to move it" : "Click the map to drop your pin"}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <MapContainer center={center} zoom={start ? 18 : 15} style={{ height: "100%", width: "100%" }}>
          {satellite ? (
            <TileLayer attribution="Tiles &copy; Esri" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxZoom={19} />
          ) : (
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} />
          )}
          <Recenter center={center} zoom={start ? 18 : 15} />
          <ClickCatcher onPick={setPin} />
          {pin && (
            <Marker
              position={[pin.lat, pin.lng]}
              icon={pinIcon}
              draggable
              eventHandlers={{ dragend: (e) => { const ll = e.target.getLatLng(); setPin({ lat: ll.lat, lng: ll.lng }); } }}
            />
          )}
        </MapContainer>
      </div>
      <div style={{ padding: 12 }}>
        <button
          type="button"
          disabled={!pin}
          onClick={() => onConfirm(pin)}
          style={{ width: "100%", minHeight: 52, borderRadius: 12, border: "none", background: "#1E8E3E", color: "#FFFFFF", fontWeight: 800, fontSize: 17, cursor: "pointer", opacity: pin ? 1 : 0.5 }}
        >
          Use This Spot
        </button>
      </div>
    </div>
  );
}
