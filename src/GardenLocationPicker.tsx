import { useEffect, useState, type MouseEvent } from "react";
import { MapPin, MapPinned, Trash2 } from "lucide-react";
import { listLocations, sessionLocationViewer, type LandFeature } from "./landModel";
import { coordinateFromPixel, pixelFromCoordinate, readLandMapBaseline } from "./landMapService";
import type { GrowingAreaLocation } from "./growingAreaStorage";
import { FieldHeading, fieldHelp } from "./GardenFormHelp";
import "./gardenLocationPicker.css";

const mapWidth = 1400;
const mapHeight = 900;

function coordinates(feature: LandFeature): Array<[number, number]> {
  if (!feature.geometry) return [];
  if (feature.geometry.type === "Point") return [feature.geometry.coordinates];
  if (feature.geometry.type === "LineString") return feature.geometry.coordinates;
  const points = feature.geometry.coordinates[0] ?? [];
  return points.length > 1 && points[0][0] === points.at(-1)?.[0] && points[0][1] === points.at(-1)?.[1] ? points.slice(0, -1) : points;
}

export function featureLocation(feature: LandFeature): GrowingAreaLocation {
  const points = coordinates(feature);
  if (!points.length) return { latitude: 0, longitude: 0 };
  const total = points.reduce((sum, point) => ({ longitude: sum.longitude + point[0], latitude: sum.latitude + point[1] }), { latitude: 0, longitude: 0 });
  return { latitude: total.latitude / points.length, longitude: total.longitude / points.length };
}

export function GardenLocationPicker({ value, mapLocationId, onChange }: { value: GrowingAreaLocation | null; mapLocationId: string | null; onChange: (location: GrowingAreaLocation | null, featureId: string | null) => void }) {
  const [baseline, setBaseline] = useState(readLandMapBaseline);
  const [features, setFeatures] = useState(() => listLocations({ viewer: sessionLocationViewer() }));
  const [latitude, setLatitude] = useState(value?.latitude.toFixed(7) ?? "");
  const [longitude, setLongitude] = useState(value?.longitude.toFixed(7) ?? "");

  useEffect(() => { setLatitude(value?.latitude.toFixed(7) ?? ""); setLongitude(value?.longitude.toFixed(7) ?? ""); }, [value?.latitude, value?.longitude]);
  useEffect(() => {
    const refreshMap = () => { setBaseline(readLandMapBaseline()); setFeatures(listLocations({ viewer: sessionLocationViewer() })); };
    window.addEventListener("hearthland-land-change", refreshMap);
    window.addEventListener("storage", refreshMap);
    window.addEventListener("focus", refreshMap);
    return () => { window.removeEventListener("hearthland-land-change", refreshMap); window.removeEventListener("storage", refreshMap); window.removeEventListener("focus", refreshMap); };
  }, []);

  function commitCoordinates() {
    if (!latitude.trim() && !longitude.trim()) { onChange(null, null); return; }
    const nextLatitude = Number(latitude), nextLongitude = Number(longitude);
    if (Number.isFinite(nextLatitude) && Number.isFinite(nextLongitude)) onChange({ latitude: nextLatitude, longitude: nextLongitude }, null);
  }

  function chooseFeature(id: string) {
    const feature = features.find((item) => item.id === id);
    if (feature?.geometry) onChange(featureLocation(feature), feature.id); else onChange(value, null);
  }

  function chooseOnMap(event: MouseEvent<HTMLButtonElement>) {
    if (!baseline) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const [nextLongitude, nextLatitude] = coordinateFromPixel((event.clientX - rect.left) / rect.width * mapWidth, (event.clientY - rect.top) / rect.height * mapHeight, mapWidth, mapHeight, baseline.bounds);
    onChange({ latitude: nextLatitude, longitude: nextLongitude }, null);
  }

  const marker = value && baseline ? pixelFromCoordinate([value.longitude, value.latitude], mapWidth, mapHeight, baseline.bounds) : null;

  return <section className="garden-location-picker" data-feedback-id="garden.location-picker">
    <div className="garden-location-head"><div><MapPinned /><span><FieldHeading label="Homestead map location" required={false} help={fieldHelp.location} /><small>Choose an existing mapped feature or tap the aerial map to save GPS coordinates.</small></span></div><a href="#landmap">Open full map</a></div>
    <div className="garden-location-controls">
      <label><FieldHeading label="Mapped feature" required={false} help={fieldHelp["mapped-feature"]} /><select value={mapLocationId ?? ""} onChange={(event) => chooseFeature(event.target.value)}><option value="">Choose a mapped feature</option>{features.filter((feature) => feature.geometry).map((feature) => <option value={feature.id} key={feature.id}>{feature.name}</option>)}</select></label>
      <label><FieldHeading label="Latitude" required={false} help={fieldHelp.latitude} /><input type="number" min="-90" max="90" step="0.0000001" value={latitude} onChange={(event) => setLatitude(event.target.value)} onBlur={commitCoordinates} /></label>
      <label><FieldHeading label="Longitude" required={false} help={fieldHelp.longitude} /><input type="number" min="-180" max="180" step="0.0000001" value={longitude} onChange={(event) => setLongitude(event.target.value)} onBlur={commitCoordinates} /></label>
      <button type="button" disabled={!value} onClick={() => onChange(null, null)}><Trash2 />Clear</button>
    </div>
    {baseline ? <button type="button" className="garden-map-canvas" aria-label="Choose growing-area location on homestead aerial map" onClick={chooseOnMap}>
      <img src={baseline.imageUrl} alt="North-up homestead aerial map" />
      <svg viewBox={`0 0 ${mapWidth} ${mapHeight}`} aria-hidden="true">{features.filter((feature) => feature.geometry).map((feature) => { const point = featureLocation(feature), [x, y] = pixelFromCoordinate([point.longitude, point.latitude], mapWidth, mapHeight, baseline.bounds); return <circle key={feature.id} cx={x} cy={y} r="8" />; })}{marker && <g className="selected-location"><circle cx={marker[0]} cy={marker[1]} r="22" /><circle cx={marker[0]} cy={marker[1]} r="9" /></g>}</svg>
      <span><MapPin />Tap to place the growing area</span>
    </button> : <div className="garden-map-missing"><MapPinned /><div><b>No Homestead Map is loaded</b><p>Load the aerial baseline in Property → Land Map, or enter latitude and longitude above.</p></div><a href="#landmap">Set up map</a></div>}
  </section>;
}
