import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import api from '../../api.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Dot } from '../../components/Icons.jsx';

// `color` becomes raw innerHTML below — only ever call this with one of the
// hardcoded hex constants defined right after this function, never with
// anything derived from order/user data.
function pin(color) {
  return L.divIcon({
    className: '',
    html: `<div style="background:${color};width:18px;height:18px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 18],
  });
}
const pickupIcon = pin('#1b2f6e');
const deliveryIcon = pin('#d95f18');

export default function OrderMap() {
  useDocumentTitle('Admin · Route Map');
  const [points, setPoints] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.ordersMap().then(setPoints).catch((e) => setError(e.message));
  }, []);

  const withCoords = points.filter((p) => p.pickup?.lat || p.delivery?.lat);

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">Route Planning Map</h1>
      <p className="text-slate-500 mb-4">
        All active orders. <span className="text-brand-600 font-semibold inline-flex items-center gap-1"><Dot className="bg-brand-600" size={8} /> Blue = pickup</span>,{' '}
        <span className="text-accent-600 font-semibold inline-flex items-center gap-1"><Dot className="bg-accent-600" size={8} /> Orange = delivery</span>.
      </p>
      {error && <div className="text-red-500 mb-3">{error}</div>}

      <div className="card overflow-hidden h-[70vh]">
        <MapContainer center={[27.7172, 85.324]} zoom={12} style={{ height: '100%', width: '100%' }}>
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
          {withCoords.map((p) => (
            <Fragmentish key={p.id} p={p} />
          ))}
        </MapContainer>
      </div>
      {withCoords.length === 0 && (
        <p className="text-center text-slate-400 mt-4">No active orders with map coordinates yet.</p>
      )}
    </div>
  );
}

function Fragmentish({ p }) {
  return (
    <>
      {p.pickup?.lat && (
        <Marker position={[p.pickup.lat, p.pickup.lng]} icon={pickupIcon}>
          <Popup>
            <b>Pickup · {p.billNo}</b><br />{p.customer} ({p.phone})<br />
            <span className="text-xs">{p.status}</span><br />{p.pickup.text}
          </Popup>
        </Marker>
      )}
      {p.delivery?.lat && (
        <Marker position={[p.delivery.lat, p.delivery.lng]} icon={deliveryIcon}>
          <Popup>
            <b>Delivery · {p.billNo}</b><br />{p.customer} ({p.phone})<br />
            <span className="text-xs">{p.status}</span><br />{p.delivery.text}
          </Popup>
        </Marker>
      )}
    </>
  );
}
