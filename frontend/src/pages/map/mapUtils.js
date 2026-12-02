// Pure helpers for the map page: view <-> URL, fetch boxes, grid-cell grouping, distance.
// No Leaflet or React here, so all of it is unit-tested (mapUtils.test.js).

export const WORLD_LAT = 85;
export const WORLD_LNG = 180;
export const MIN_ZOOM = 2;
export const MAX_ZOOM = 19;
const EARTH_RADIUS_KM = 6371;

/** @param {number} v @param {number} lo @param {number} hi @returns {number} */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** @param {number} v @returns {number} */
const round4 = (v) => Number(v.toFixed(4));

/**
 * The map view kept in the URL (`/map?lat=&lng=&z=`), so Back from a profile returns to it.
 * Untrusted input: every value must be a finite number; out-of-range values are clamped.
 * @param {URLSearchParams} params
 * @returns {{ lat: number, lng: number, zoom: number } | null}
 */
export function parseView(params) {
  const raw = ['lat', 'lng', 'z'].map((k) => params.get(k));
  if (raw.some((v) => v === null || v.trim() === '')) return null;
  const [lat, lng, z] = raw.map(Number);
  if (![lat, lng, z].every(Number.isFinite)) return null;
  return {
    lat: clamp(lat, -WORLD_LAT, WORLD_LAT),
    lng: clamp(lng, -WORLD_LNG, WORLD_LNG),
    zoom: clamp(Math.round(z), MIN_ZOOM, MAX_ZOOM),
  };
}

/**
 * @param {{ lat: number, lng: number }} center
 * @param {number} zoom
 * @returns {{ lat: string, lng: string, z: string }}
 */
export function formatView(center, zoom) {
  return { lat: center.lat.toFixed(4), lng: center.lng.toFixed(4), z: String(Math.round(zoom)) };
}

/**
 * @typedef {{ min_lat: number, max_lat: number, min_lng: number, max_lng: number }} Box
 */

/**
 * Query box for `GET /profiles/map`: clamped to what the API accepts (no antimeridian crossing).
 * @param {{ south: number, north: number, west: number, east: number }} b
 * @returns {Box | null} null when the clamped box is empty
 */
export function boxFromBounds(b) {
  const box = {
    min_lat: round4(clamp(b.south, -90, 90)),
    max_lat: round4(clamp(b.north, -90, 90)),
    min_lng: round4(clamp(b.west, -180, 180)),
    max_lng: round4(clamp(b.east, -180, 180)),
  };
  if (box.min_lat >= box.max_lat || box.min_lng >= box.max_lng) return null;
  return box;
}

/**
 * @param {Box | null} outer
 * @param {Box} inner
 * @returns {boolean}
 */
export function boxContains(outer, inner) {
  if (!outer) return false;
  return (
    inner.min_lat >= outer.min_lat && inner.max_lat <= outer.max_lat &&
    inner.min_lng >= outer.min_lng && inner.max_lng <= outer.max_lng
  );
}

/**
 * Identity of the grid cell a user is shown in (the API returns the cell centre).
 * @param {{ latitude: number, longitude: number }} u
 * @returns {string}
 */
export const cellKey = (u) => `${u.latitude},${u.longitude}`;

const byOnlineThenShared = (a, b) =>
  Number(b.is_online) - Number(a.is_online) || (b.shared_tags || 0) - (a.shared_tags || 0);

/**
 * Users in one grid cell share coordinates (DESIGN.md, Map privacy): one marker per cell.
 * Each cell lists online people first, then by shared interests. The input is not mutated.
 * @template {{ latitude: number, longitude: number, is_online: boolean, shared_tags: number }} U
 * @param {U[]} users
 * @returns {{ key: string, users: U[] }[]}
 */
export function groupByCell(users) {
  const cells = new Map();
  for (const u of users) {
    const key = cellKey(u);
    cells.set(key, [...(cells.get(key) || []), u]);
  }
  return [...cells].map(([key, members]) => ({ key, users: [...members].sort(byOnlineThenShared) }));
}

/**
 * What a cell's pin shows; a marker is rebuilt only when this changes.
 * @param {{ user_id: number, is_online: boolean, photo_url?: string | null }[]} users
 * @returns {string}
 */
export function cellSignature(users) {
  return users.map((u) => `${u.user_id}:${u.is_online ? 1 : 0}:${u.photo_url || ''}`).join('|');
}

/**
 * Map filters as the shared filter controls hold them: strings, '' meaning no bound.
 * @typedef {{ online: boolean, minAge: string, maxAge: string, minFame: string, maxFame: string }} MapFilters
 */
export const NO_MAP_FILTERS = Object.freeze({ online: false, minAge: '', maxAge: '', minFame: '', maxFame: '' });

// Bounds equal to these filter nothing on the server, so they are not sent or counted.
const NO_OP = { minAge: 18, minFame: 0, maxFame: 100 };
const isBound = (key, v) => String(v).trim() !== '' && Number(v) !== NO_OP[key];

/**
 * Query parameters for `GET /profiles/map` (optional filters, DESIGN.md §5).
 * @param {MapFilters} f
 * @returns {Record<string, number | boolean>}
 */
export function filtersToParams(f) {
  const params = {};
  if (f.online) params.online_only = true;
  const keys = { minAge: 'min_age', maxAge: 'max_age', minFame: 'min_fame', maxFame: 'max_fame' };
  for (const [key, name] of Object.entries(keys)) {
    if (isBound(key, f[key])) params[name] = Number(f[key]);
  }
  return params;
}

/**
 * Active filters for the control's badge: online, the age range and the fame range count once each.
 * @param {MapFilters} f
 * @returns {number}
 */
export function countActiveFilters(f) {
  const age = isBound('minAge', f.minAge) || isBound('maxAge', f.maxAge);
  const fame = isBound('minFame', f.minFame) || isBound('maxFame', f.maxFame);
  return [f.online, age, fame].filter(Boolean).length;
}

const rad = (deg) => (deg * Math.PI) / 180;

/**
 * Great-circle distance in whole km, at least 1 (same rounding as browse's distance_km).
 * @param {{ lat: number, lng: number }} a
 * @param {{ lat: number, lng: number }} b
 * @returns {number}
 */
export function distanceKm(a, b) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  const km = 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.max(1, Math.round(km));
}
