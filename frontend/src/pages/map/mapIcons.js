import L from 'leaflet';

// Leaflet divIcons built from DOM nodes: textContent and properties only, never HTML from user data.

const PIN_SIZE = 44;
const PIN_PHOTO_SIZE = 38; // inside the 3px white ring

/**
 * Accessible name and tooltip of a cell's pin: "Lena, 27, online" or "3 people here".
 * @param {{ first_name?: string, username?: string, age?: number | null, is_online?: boolean }[]} users
 * @returns {string}
 */
export function pinTitle(users) {
  if (users.length > 1) return `${users.length} people here`;
  const [u] = users;
  const parts = [u.first_name || u.username || 'Someone'];
  if (u.age != null) parts.push(String(u.age));
  if (u.is_online) parts.push('online');
  return parts.join(', ');
}

function buildFace(first) {
  const face = document.createElement('div');
  face.className = 'map-pin-face';
  const initial = (first.first_name || first.username || '?').charAt(0).toUpperCase();
  if (!first.photo_url) {
    face.textContent = initial;
    return face;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.width = PIN_PHOTO_SIZE;
  img.height = PIN_PHOTO_SIZE;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.onerror = () => {
    img.remove();
    face.textContent = initial;
  };
  img.src = first.photo_url;
  face.appendChild(img);
  return face;
}

/** One pin per grid cell: the first person's photo, an online dot or a head count. */
export function buildPinIcon(users) {
  const first = users[0];
  const root = document.createElement('div');
  root.className = 'map-pin';
  root.appendChild(buildFace(first));

  if (users.length === 1 && first.is_online) {
    const dot = document.createElement('span');
    dot.className = 'map-pin-online';
    root.appendChild(dot);
  }
  if (users.length > 1) {
    const badge = document.createElement('span');
    badge.className = 'map-pin-count';
    badge.textContent = String(users.length);
    root.appendChild(badge);
  }
  return L.divIcon({
    html: root,
    className: 'map-pin-wrap',
    iconSize: [PIN_SIZE, PIN_SIZE],
    iconAnchor: [PIN_SIZE / 2, PIN_SIZE / 2],
  });
}

/** Nearby cells merged into one bubble showing how many people they hold. */
export function buildClusterIcon(cluster) {
  const people = cluster.getAllChildMarkers().reduce((n, m) => n + (m.options.people || 1), 0);
  const root = document.createElement('div');
  root.className = 'map-cluster';
  // Leaflet makes the icon a focusable button named by its text: say what the number means.
  const count = document.createElement('span');
  count.setAttribute('aria-hidden', 'true');
  count.textContent = String(people);
  const label = document.createElement('span');
  label.className = 'map-sr-only';
  label.textContent = `${people} ${people === 1 ? 'person' : 'people'} nearby, activate to zoom in`;
  root.append(count, label);
  const size = people < 10 ? 40 : people < 100 ? 48 : 56;
  return L.divIcon({ html: root, className: 'map-pin-wrap', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

export function buildSelfIcon() {
  const root = document.createElement('div');
  root.className = 'map-self';
  root.textContent = 'You';
  return L.divIcon({ html: root, className: 'map-pin-wrap', iconSize: [40, 40], iconAnchor: [20, 20] });
}
