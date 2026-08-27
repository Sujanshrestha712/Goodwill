// Distance-based delivery pricing, tiered by service zone.
// Origin is the shop's own location (configurable via env — SHOP_LAT/SHOP_LNG).
// Within Kathmandu Valley (Kathmandu/Bhaktapur/Lalitpur): Rs. 12/km from the
// shop. Outside the valley (rest of Nepal): a flat Rs. 150 regardless of
// distance — a per-km rate stops making sense once "delivery" means shipping
// rather than a scooter run. Orders at or above the free threshold always
// ship free, in or out of the valley. Falls back to a flat fee only when we
// have no coordinates to measure with (e.g. an address with no map pin).

const SHOP_LAT = Number(process.env.SHOP_LAT) || 27.6840773; // Delivery dispatch point: Gankhu Rd, Madhyapur Thimi (from Google Maps — adjust via .env)
const SHOP_LNG = Number(process.env.SHOP_LNG) || 85.3963559;

export const RATE_PER_KM = 12; // NPR per km, within the valley
export const FREE_DELIVERY_MIN = 1000; // NPR — order subtotal (excludes delivery fee) at/above this ships free
const MIN_FEE = 20; // floor so a very-close delivery below the threshold isn't literally Rs. 0
const FALLBACK_FEE = 100; // used only when we can't measure distance

// Kathmandu Valley isn't a circle, but real district boundary polygons aren't
// available here — the shop itself sits inside the valley, so a radius from
// it is a reasonable stand-in for "Kathmandu/Bhaktapur/Lalitpur" vs "the rest
// of Nepal." ~20km comfortably covers the built-up valley floor. Adjust this
// one constant if it's including/excluding the wrong areas in practice.
export const VALLEY_RADIUS_KM = 20;
export const OUTSIDE_VALLEY_FLAT_FEE = 150;

// Quick Service has its own, tighter service area than the general valley
// pickup zone — a 24-hour turnaround only works if both the pickup and
// delivery legs are fast, so it's offered inside a hand-drawn core-urban
// boundary (central Kathmandu/Lalitpur/Bhaktapur), or up to 1km past its
// edge. Vertices below were read off the reference map screenshot relative
// to nearby landmarks (Gokarneshwor in the north, Bhaktapur in the east,
// south Lalitpur in the south, Kirtipur in the west) — they're a best-effort
// estimate, not an exact export of the original drawing. Replace with exact
// coordinates (e.g. a KML/GeoJSON export from Google My Maps) if precision
// against a specific street matters.
export const QUICK_SERVICE_RATE_PER_KM = 15; // NPR per km — Quick Service's own delivery rate
export const QUICK_SERVICE_BORDER_BUFFER_KM = 1;
const QUICK_SERVICE_ZONE = [
  { lat: 27.745, lng: 85.355 }, // north — near Gokarneshwor / Samakhushi
  { lat: 27.673, lng: 85.415 }, // east — near Bhaktapur / Suryabinayak
  { lat: 27.640, lng: 85.315 }, // south — south of Lalitpur
  { lat: 27.680, lng: 85.275 }, // west — near Kirtipur
];

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Distance in km from the shop, or null if coordinates aren't known yet.
export function distanceFromShopKm(lat, lng) {
  if (lat == null || lng == null) return null;
  return haversineKm(SHOP_LAT, SHOP_LNG, lat, lng);
}

// Pickup is only offered within the valley — the shop physically collects
// laundry itself and can't scooter it in from another district.
export function isWithinValley(lat, lng) {
  const km = distanceFromShopKm(lat, lng);
  return km != null && km <= VALLEY_RADIUS_KM;
}

// Flat-earth projection, accurate enough at this scale (the zone is ~15km
// across) — converts lat/lng into local km-offsets so the point-in-polygon
// and distance-to-edge math below can use plain 2D geometry instead of
// spherical trig.
function toXY(lat, lng, originLat) {
  const kmPerDegLat = 110.574;
  const kmPerDegLng = 111.32 * Math.cos((originLat * Math.PI) / 180);
  return { x: lng * kmPerDegLng, y: lat * kmPerDegLat };
}

function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegmentKm(pt, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  let t = len2 === 0 ? 0 : ((pt.x - a.x) * abx + (pt.y - a.y) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(pt.x - (a.x + t * abx), pt.y - (a.y + t * aby));
}

// Inside the drawn zone, or up to QUICK_SERVICE_BORDER_BUFFER_KM past its
// nearest edge.
export function isWithinQuickServiceZone(lat, lng) {
  if (lat == null || lng == null) return false;
  const originLat = QUICK_SERVICE_ZONE[0].lat;
  const poly = QUICK_SERVICE_ZONE.map((p) => toXY(p.lat, p.lng, originLat));
  const pt = toXY(lat, lng, originLat);
  if (pointInPolygon(pt, poly)) return true;
  let minDist = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    minDist = Math.min(minDist, distToSegmentKm(pt, poly[i], poly[j]));
  }
  return minDist <= QUICK_SERVICE_BORDER_BUFFER_KM;
}

// subtotal = item total only, never includes the delivery fee.
// deliveryLoc = { lat, lng } of the customer's delivery address (or null/undefined).
// isQuickService = whether every item in the order is Quick Service eligible
// — priced at its own flat per-km rate instead of the valley/outside tiers
// (Quick Service orders are already geofenced to the tight zone above, so
// the "outside the valley" flat fee never applies to them).
export function computeDeliveryFee(subtotal, deliveryLoc, isQuickService = false) {
  if (subtotal <= 0) return { fee: 0, free: true };
  if (subtotal >= FREE_DELIVERY_MIN) return { fee: 0, free: true };
  const km = distanceFromShopKm(deliveryLoc?.lat, deliveryLoc?.lng);
  if (km == null) return { fee: FALLBACK_FEE, free: false };
  if (isQuickService) return { fee: Math.max(MIN_FEE, Math.round(km * QUICK_SERVICE_RATE_PER_KM)), free: false };
  if (km > VALLEY_RADIUS_KM) return { fee: OUTSIDE_VALLEY_FLAT_FEE, free: false };
  return { fee: Math.max(MIN_FEE, Math.round(km * RATE_PER_KM)), free: false };
}
