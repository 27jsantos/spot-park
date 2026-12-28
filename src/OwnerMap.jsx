// Every lot on one map. The number on a pin is its open spots right now.
// Lots too close together to tell apart share one pin ("25 Lots"). Click it to zoom in.
import React, { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";

function pin(text, color, on, wide = 46) {
  return L.divIcon({ className: "ow-pin" + (on ? " on" : ""), html: `<b style="--c:${color}">${text}</b>`, iconSize: [wide, 28], iconAnchor: [wide / 2, 14] });
}

function Pins({ places, stats, tone, picked, onPick }) {
  const [zoom, setZoom] = useState(null);
  const map = useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const groups = [];
  const z = zoom ?? map.getZoom();
  places.forEach((lot) => {
    const at = map.project([lot.latitude, lot.longitude], z);
    // At the closest zoom every lot gets its own pin.
    const near = z < map.getMaxZoom() && groups.find((g) => Math.abs(g.at.x - at.x) < 50 && Math.abs(g.at.y - at.y) < 30);
    if (near) near.lots.push(lot); else groups.push({ at, lots: [lot] });
  });
  return groups.map(({ lots }) => {
    const l = lots[0], on = lots.some((x) => x.id === picked);
    if (lots.length > 1) {
      const worst = Math.max(...lots.map((x) => stats.byLot[String(x.id)]?.full ?? -1));
      return <Marker key={"group" + l.id} position={[l.latitude, l.longitude]} title={lots.map((x) => x.name).slice(0, 12).join(", ")} alt={`${lots.length} lots`} icon={pin(lots.length + " Lots", worst < 0 ? "#A9BCDD" : tone(worst), on, 74)}
        eventHandlers={{ click: () => { const area = L.latLngBounds(lots.map((x) => [x.latitude, x.longitude])); const next = Math.min(map.getMaxZoom(), Math.max(map.getZoom() + 2, map.getBoundsZoom(area, false, [80, 80]))); map.setView(area.getCenter(), next); } }} />;
    }
    const s = stats.byLot[String(l.id)] || {};
    return <Marker key={l.id} position={[l.latitude, l.longitude]} zIndexOffset={on ? 1000 : 0} title={`${l.name}: ${s.open == null ? "no count" : s.open + " open"}`} alt={l.name}
      icon={pin(s.open == null ? "—" : s.open, s.full == null ? "#A9BCDD" : tone(s.full), on)} eventHandlers={{ click: () => onPick(l) }} />;
  });
}
// Zooms so every lot is in view, again only when the lots change.
function FitAll({ places }) {
  const map = useMap();
  const key = places.map((l) => `${l.latitude},${l.longitude}`).join(" ");
  useEffect(() => {
    const fit = () => { map.invalidateSize(); map.fitBounds(places.map((l) => [l.latitude, l.longitude]), { padding: [44, 44], maxZoom: 16, animate: false }); };
    fit();
    map.attributionControl.setPrefix(false);
    const watch = new ResizeObserver(fit);
    watch.observe(map.getContainer());
    return () => watch.disconnect();
  }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function OwnerMap({ lots, stats, tone, picked, onPick }) {
  const places = useMemo(() => lots.filter((l) => l.latitude != null && l.longitude != null), [lots]);
  const [satellite, setSatellite] = useState(false);
  const missing = lots.length - places.length;
  return (
    <section className="ow-panel ow-mapbox">
      <div className="ow-bar"><h2>Map</h2>{missing > 0 && <span className="ow-note">{missing} {missing === 1 ? "Lot Has" : "Lots Have"} No Map Location</span>}
        {places.length > 0 && <div className="ow-seg" role="group" aria-label="Map style"><button type="button" aria-pressed={!satellite} onClick={() => setSatellite(false)}>Streets</button><button type="button" aria-pressed={satellite} onClick={() => setSatellite(true)}>Satellite</button></div>}
      </div>
      {!places.length ? <div className="ow-empty">None of your lots have a map location yet.</div> : (
        <MapContainer className="ow-map" center={[places[0].latitude, places[0].longitude]} zoom={15} maxZoom={19} scrollWheelZoom={false}>
          {satellite ? (
            <>
              <TileLayer key="sat" url={ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}"} attribution="Tiles &copy; Esri" maxZoom={19} />
              <TileLayer key="sat-roads" url={ESRI + "Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}"} maxZoom={19} />
              <TileLayer key="sat-names" url={ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"} maxZoom={19} />
            </>
          ) : (
            <TileLayer key="map" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' maxZoom={19} />
          )}
          <Pins places={places} stats={stats} tone={tone} picked={picked} onPick={onPick} />
          <FitAll places={places} />{/* after Pins, so Pins hears the first zoom */}
        </MapContainer>
      )}
    </section>
  );
}
