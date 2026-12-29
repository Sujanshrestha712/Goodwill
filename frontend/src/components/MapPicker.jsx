import { useEffect, useId, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import { LocationIcon, CheckIcon, WarningIcon } from './Icons.jsx';

// Fix default marker icons (Leaflet references local asset paths that Vite doesn't bundle).
const icon = new L.Icon({
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const KATHMANDU = { lat: 27.7172, lng: 85.324 };

function ClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function Recenter({ lat, lng }) {
  const map = useMap();
  useEffect(() => {
    if (lat && lng) map.setView([lat, lng], Math.max(map.getZoom(), 15));
  }, [lat, lng]);
  return null;
}

// Leaflet measures its container synchronously on init. On first mobile
// mount that container isn't always at its final size yet (mid-layout), so
// the map's internal size cache goes stale and everything renders at the
// wrong scale — confirmed live at 606px internal width inside a 375px
// viewport. Re-measuring once the container has actually settled fixes it.
function InvalidateSizeOnMount() {
  const map = useMap();
  useEffect(() => {
    const id = setTimeout(() => map.invalidateSize(), 100);
    return () => clearTimeout(id);
  }, [map]);
  return null;
}

// Nominatim (OpenStreetMap) free geocoding — no API key required.
async function geocode(query) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=np&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  return res.ok ? res.json() : [];
}
async function reverseGeocode(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) return '';
  const data = await res.json();
  return data.display_name || '';
}

/**
 * value: { text, lat, lng }
 * onChange: (next) => void
 */
export default function MapPicker({ label, value, onChange, color = 'brand' }) {
  const inputId = useId();
  const [query, setQuery] = useState(value?.text || '');
  const [results, setResults] = useState([]);
  const [showResults, setShowResults] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const debounce = useRef();
  const lastQuery = useRef('');

  useEffect(() => {
    setQuery(value?.text || '');
  }, [value?.text]);

  useEffect(() => () => clearTimeout(debounce.current), []);

  function handleSearchInput(v) {
    setQuery(v);
    onChange({ ...value, text: v });
    clearTimeout(debounce.current);
    if (v.trim().length < 3) {
      setSearching(false);
      setResults([]);
      return setShowResults(false);
    }
    setSearching(true);
    debounce.current = setTimeout(async () => {
      lastQuery.current = v;
      const r = await geocode(v);
      // A slower earlier request can resolve after a faster later one — only
      // apply results if they're still for the most recent thing typed.
      if (lastQuery.current !== v) return;
      setResults(r);
      setShowResults(true);
      setSearching(false);
    }, 400);
  }

  async function pickCoords(lat, lng, text) {
    const addr = text || (await reverseGeocode(lat, lng));
    onChange({ text: addr, lat, lng });
    setQuery(addr);
    setShowResults(false);
  }

  function useMyLocation() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await pickCoords(pos.coords.latitude, pos.coords.longitude);
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const marker = value?.lat && value?.lng ? { lat: value.lat, lng: value.lng } : null;
  const center = marker || KATHMANDU;

  return (
    <div>
      {label && <label htmlFor={inputId} className="label">{label}</label>}
      <div className="relative">
        <input
          id={inputId}
          className="input pr-28"
          placeholder="Type an address, or drop a pin on the map…"
          value={query}
          onChange={(e) => handleSearchInput(e.target.value)}
          onFocus={() => results.length && setShowResults(true)}
        />
        <button
          type="button"
          onClick={useMyLocation}
          className="absolute right-1.5 top-1.5 text-xs font-medium px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200"
        >
          {locating ? '…' : <span className="inline-flex items-center gap-1"><LocationIcon size={13} /> My location</span>}
        </button>
        {searching && (
          <div className="absolute z-[500] mt-1 w-full bg-white rounded-xl shadow-lg border border-slate-100 px-4 py-2.5 text-sm text-slate-400">
            Searching…
          </div>
        )}
        {!searching && showResults && (
          <ul className="absolute z-[500] mt-1 w-full bg-white rounded-xl shadow-lg border border-slate-100 max-h-60 overflow-auto">
            {results.length > 0 ? (
              results.map((r) => (
                <li key={r.place_id}>
                  <button
                    type="button"
                    onClick={() => pickCoords(parseFloat(r.lat), parseFloat(r.lon), r.display_name)}
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-brand-50 border-b border-slate-50"
                  >
                    {r.display_name}
                  </button>
                </li>
              ))
            ) : (
              <li className="px-4 py-2.5 text-sm text-slate-400">
                No matches for "{query}" — try a shorter search, or drop a pin on the map below.
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="mt-3 h-64 overflow-hidden rounded-2xl border border-slate-200">
        <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickHandler onPick={(lat, lng) => pickCoords(lat, lng)} />
          <Recenter lat={marker?.lat} lng={marker?.lng} />
          <InvalidateSizeOnMount />
          {marker && <Marker position={[marker.lat, marker.lng]} icon={icon} />}
        </MapContainer>
      </div>
      {/* Typing an address sets only `text` — a pin (lat/lng) is what actually
          gets someone to the door, and checkout refuses to continue without
          one. Say so here, the moment there is text but no pin, instead of
          letting the customer discover it from a validation error after they
          have filled in the rest of a long page. */}
      {marker ? (
        <p className="mt-1.5 text-xs text-green-700">
          <CheckIcon size={13} className="text-green-600" /> Pin set at {marker.lat.toFixed(5)}, {marker.lng.toFixed(5)} — tap the map to move it.
        </p>
      ) : query.trim() ? (
        <p className="mt-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <WarningIcon size={13} /> No pin dropped yet. Choose one of the suggestions above, tap “My location”,
          or tap the map — we need the exact spot, not just the typed address.
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-slate-400">
          Search above, tap “My location”, or tap the map to drop a pin.
        </p>
      )}
    </div>
  );
}
