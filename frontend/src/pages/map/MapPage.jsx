import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
// Plugin attaches L.markerClusterGroup to the global L that leaflet sets; import it after leaflet.
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { LocateFixed, MapPin, Minus, Plus, SlidersHorizontal, X } from 'lucide-react';
import { usePageHeader } from '../../context/HeaderContext';
import CupLoading from '../../components/ui/CupLoading';
import LocationPicker from '../../components/ui/LocationPicker';
import { getMapUsers, getMyProfile } from '../../api/profilesApi';
import { apiError } from '../../api/errors';
import { hideDeprecatedMouseEventProps } from '../../utils/leafletFirefoxFix';
import { buildClusterIcon, buildPinIcon, buildSelfIcon, pinTitle } from './mapIcons';
import MapCard from './MapCard';
import MapFilters from './MapFilters';
import {
  MAX_ZOOM, MIN_ZOOM, NO_MAP_FILTERS, WORLD_LAT, WORLD_LNG,
  boxContains, boxFromBounds, cellKey, cellSignature, countActiveFilters, distanceKm, filtersToParams,
  formatView, groupByCell, parseView,
} from './mapUtils';
import './MapPage.css';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
const WORLD_BOUNDS = [[-WORLD_LAT, -WORLD_LNG], [WORLD_LAT, WORLD_LNG]];
const WORLD_VIEW = { lat: 25, lng: 10, zoom: MIN_ZOOM };
const HOME_ZOOM = 11;
const MAP_LIMIT = 200; // keep in sync with the backend cap
const DEBOUNCE_MS = 450;
// Fetch half a viewport beyond each edge, so small pans are served from the last response.
const FETCH_PAD = 0.5;
// Cells closer than this on screen share a bubble; from MAX_CLUSTER_ZOOM on every cell shows.
const CLUSTER_RADIUS_PX = 60;
const MAX_CLUSTER_ZOOM = 14;
const SELECTED_Z = 1000;
const PIN_CLEARANCE_PX = 40; // space kept between a selected pin and the top of the card
const FILTER_DEBOUNCE_MS = 350; // sliders change on every step: refetch once they settle
const LIMIT_TEXT = `Showing the ${MAP_LIMIT} most popular people here. Zoom in to see everyone.`;
const PAGE_HEADER = { title: 'People near you', phoneTitle: false };

const plainBounds = (b) => ({ south: b.getSouth(), north: b.getNorth(), west: b.getWest(), east: b.getEast() });
const isActivateKey = (e) => e.key === 'Enter' || e.key === ' ';
const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function moveTo(map, pos, zoom) {
  if (prefersReducedMotion()) map.setView([pos.lat, pos.lng], zoom);
  else map.flyTo([pos.lat, pos.lng], zoom);
}

// One notice at a time: an error, then an empty area, then the cap, then loading.
function pickStatus({ error, loading, loaded, count, filtered }) {
  if (error) return { tone: 'error', text: error };
  if (loaded && !loading && count === 0) {
    return filtered
      ? { tone: 'empty', text: 'No one here matches your filters.', action: 'clear' }
      : { tone: 'empty', text: 'No one in this area yet.', action: 'zoom' };
  }
  if (count >= MAP_LIMIT) return { tone: 'soft', text: LIMIT_TEXT };
  if (loading) return { tone: 'loading', text: 'Loading people…' };
  return null;
}

export default function MapPage() {
  usePageHeader(PAGE_HEADER);
  const [searchParams, setSearchParams] = useSearchParams();
  // Read once: after that the map owns the view and writes it back to the URL.
  const [initialView] = useState(() => parseView(searchParams));

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null); // cluster group
  const entriesRef = useRef(new Map()); // cell key -> { marker, sig }
  const selfMarkerRef = useRef(null);
  const homeRef = useRef(null);
  const invalidateRef = useRef(null); // forgets the last fetched box, so the next move refetches
  const selectedKeyRef = useRef(null);
  const setParamsRef = useRef(setSearchParams);
  const cardRef = useRef(null);
  const locationBtnRef = useRef(null);
  const filtersBtnRef = useRef(null);
  const reloadRef = useRef(null); // refetch the current view, ignoring the last response
  const filtersRef = useRef(NO_MAP_FILTERS); // read by the map's fetch
  const filterTimerRef = useRef(null);

  const [ready, setReady] = useState(false); // viewer's profile fetched
  const [home, setHome] = useState(null); // viewer's own position (shown to them only)
  const [locationLabel, setLocationLabel] = useState(null);
  const [users, setUsers] = useState([]);
  const [loaded, setLoaded] = useState(false); // at least one successful fetch
  const [selectedKey, setSelectedKey] = useState(null); // grid cell whose people the card lists
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null); // 'location' | 'filters' | null: one panel at a time
  const [filters, setFilters] = useState(NO_MAP_FILTERS);
  const [zoom, setZoom] = useState(initialView?.zoom ?? HOME_ZOOM);
  const activeFilters = countActiveFilters(filters);

  useEffect(() => () => clearTimeout(filterTimerRef.current), []);

  useEffect(() => {
    setParamsRef.current = setSearchParams;
  }, [setSearchParams]);

  // Viewer's stored position: where the map opens when the URL names no view.
  useEffect(() => {
    let cancelled = false;
    getMyProfile()
      .then((p) => {
        if (cancelled) return;
        if (p?.latitude != null && p?.longitude != null) {
          const pos = { lat: p.latitude, lng: p.longitude };
          homeRef.current = pos;
          setHome(pos);
          setLocationLabel(p.location_label ?? null);
        } else {
          setPanel('location');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(apiError(err, 'Could not load your profile.'));
        setPanel('location');
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Create the map once; destroy it on unmount.
  useEffect(() => {
    if (!ready || !containerRef.current) return undefined;
    const start = initialView ?? (homeRef.current ? { ...homeRef.current, zoom: HOME_ZOOM } : WORLD_VIEW);
    hideDeprecatedMouseEventProps();
    const map = L.map(containerRef.current, {
      center: [start.lat, start.lng],
      zoom: start.zoom,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      maxBounds: WORLD_BOUNDS,
      maxBoundsViscosity: 1.0,
      worldCopyJump: false,
      zoomControl: false, // the page draws its own, in the app's style
    });
    // `bounds` is what makes noWrap effective: without it Leaflet still requests tiles left and right
    // of the world (x = -1, 4 at zoom 2), which tile.openstreetmap.org answers with HTTP 400.
    L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: MAX_ZOOM, noWrap: true, bounds: WORLD_BOUNDS }).addTo(map);
    layerRef.current = L.markerClusterGroup({
      iconCreateFunction: buildClusterIcon,
      showCoverageOnHover: false,
      maxClusterRadius: CLUSTER_RADIUS_PX,
      // Clicking a bubble zooms to it; cells left at max zoom keep the per-cell list on click.
      spiderfyOnMaxZoom: false,
      disableClusteringAtZoom: MAX_CLUSTER_ZOOM,
    })
      // Zooming into a bubble re-groups cells: an open card would describe a stale pin.
      .on('clusterclick', () => setSelectedKey(null))
      // markercluster already zooms a bubble on Enter; Space does the same, as on any button.
      .on('clusterkeypress', (e) => {
        if (e.originalEvent.key !== ' ') return;
        e.originalEvent.preventDefault();
        setSelectedKey(null);
        e.layer.zoomToBounds({ padding: [40, 40] });
      })
      .addTo(map);
    mapRef.current = map;

    let timer = null;
    let controller = null;
    // Last successful fetch: while the viewport stays inside it and the cap did not cut it,
    // that response already holds everyone visible, so panning needs no request.
    let lastOk = null;
    invalidateRef.current = () => {
      lastOk = null;
    };
    reloadRef.current = () => {
      clearTimeout(timer);
      lastOk = null;
      load();
    };

    const load = async () => {
      const viewport = boxFromBounds(plainBounds(map.getBounds()));
      if (!viewport) return;
      if (lastOk && !lastOk.truncated && boxContains(lastOk.box, viewport)) {
        // Back inside what is already drawn: a request still out for a box left behind must not land.
        if (controller) {
          controller.abort();
          controller = null;
          setLoading(false);
        }
        return;
      }
      if (controller) controller.abort();
      const mine = new AbortController();
      controller = mine;
      setLoading(true);
      try {
        const filterParams = filtersToParams(filtersRef.current);
        let box = boxFromBounds(plainBounds(map.getBounds().pad(FETCH_PAD))) ?? viewport;
        let data = await getMapUsers({ ...box, ...filterParams }, mine.signal);
        // The padded box hit the cap, so the screen itself may be cut: ask for the screen alone.
        if (data.length >= MAP_LIMIT && box !== viewport) {
          box = viewport;
          data = await getMapUsers({ ...box, ...filterParams }, mine.signal);
        }
        if (mine.signal.aborted) return;
        lastOk = { box, truncated: data.length >= MAP_LIMIT };
        const keys = new Set(data.map(cellKey));
        setUsers(data);
        setSelectedKey((k) => (k && keys.has(k) ? k : null));
        setLoaded(true);
        setError(null);
      } catch (err) {
        if (mine.signal.aborted || err?.code === 'ERR_CANCELED') return;
        lastOk = null; // any later move retries
        setError(apiError(err, 'Could not load people on the map.'));
      } finally {
        if (controller === mine) setLoading(false);
      }
    };

    map.on('moveend', () => {
      setParamsRef.current(formatView(map.getCenter(), map.getZoom()), { replace: true });
      clearTimeout(timer);
      timer = setTimeout(load, DEBOUNCE_MS);
    });
    map.on('zoomend', () => setZoom(map.getZoom()));
    map.on('click', () => setSelectedKey(null));
    setZoom(map.getZoom());
    load();

    return () => {
      clearTimeout(timer);
      if (controller) controller.abort();
      invalidateRef.current = null;
      reloadRef.current = null;
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      entriesRef.current = new Map();
      selfMarkerRef.current = null;
    };
  }, [ready, initialView]);

  // One marker per grid cell, updated in place: only cells that appeared, left or changed
  // (people, online status, photo) are touched, so pins don't flicker or reload their photos.
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const prev = entriesRef.current;
    const next = new Map();
    const added = [];
    const removed = [];
    for (const { key, users: cell } of groupByCell(users)) {
      const sig = cellSignature(cell);
      const old = prev.get(key);
      if (old && old.sig === sig) {
        next.set(key, old);
        continue;
      }
      if (old) removed.push(old.marker);
      const marker = L.marker([cell[0].latitude, cell[0].longitude], {
        icon: buildPinIcon(cell),
        title: pinTitle(cell),
        riseOnHover: true,
        people: cell.length,
        zIndexOffset: selectedKeyRef.current === key ? SELECTED_Z : 0,
      })
        .on('click', () => setSelectedKey(key))
        .on('keypress', (e) => {
          if (!isActivateKey(e.originalEvent)) return;
          e.originalEvent.preventDefault();
          setSelectedKey(key);
        })
        // The cluster layer re-creates the icon element when a cell leaves a bubble.
        .on('add', () => marker.getElement()?.classList.toggle('is-selected', selectedKeyRef.current === key));
      next.set(key, { marker, sig });
      added.push(marker);
    }
    prev.forEach((entry, key) => {
      if (!next.has(key)) removed.push(entry.marker);
    });
    layer.removeLayers(removed);
    layer.addLayers(added); // one batch: a single re-cluster
    entriesRef.current = next;
  }, [users, ready]);

  // Highlight the selected cell's pin and lift it above its neighbours.
  useEffect(() => {
    selectedKeyRef.current = selectedKey;
    entriesRef.current.forEach(({ marker }, key) => {
      const on = key === selectedKey;
      marker.getElement()?.classList.toggle('is-selected', on);
      if (marker.options.zIndexOffset !== (on ? SELECTED_Z : 0)) marker.setZIndexOffset(on ? SELECTED_Z : 0);
    });
  }, [selectedKey, users]);

  // When a cell is picked (not on every refetch while it is open): keep its pin clear of the
  // card, then move focus into the card.
  useEffect(() => {
    if (!selectedKey) return;
    const map = mapRef.current;
    const marker = entriesRef.current.get(selectedKey)?.marker;
    const card = cardRef.current;
    if (map && marker && card) {
      const pin = map.latLngToContainerPoint(marker.getLatLng());
      const mapRect = map.getContainer().getBoundingClientRect();
      const clearBottom = card.getBoundingClientRect().top - mapRect.top - PIN_CLEARANCE_PX;
      if (pin.y > clearBottom) map.panBy([0, pin.y - clearBottom], { animate: !prefersReducedMotion() });
    }
    card?.focus({ preventScroll: true });
  }, [selectedKey]);

  // Esc closes the card (focus back on its pin), else the open panel (focus back on its button).
  useEffect(() => {
    if (!selectedKey && !panel) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const inPanel = !!document.activeElement?.closest('.map-panel');
      if (selectedKey && !(inPanel && panel)) {
        setSelectedKey(null);
        focusPinOrMap(selectedKey);
      } else {
        closePanel();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedKey, panel]);

  // The viewer's own (exact) position, drawn for themselves only.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (selfMarkerRef.current) {
      selfMarkerRef.current.remove();
      selfMarkerRef.current = null;
    }
    if (home) {
      selfMarkerRef.current = L.marker([home.lat, home.lng], {
        icon: buildSelfIcon(),
        title: 'Your location',
        interactive: false,
        keyboard: false,
        zIndexOffset: -1000,
      }).addTo(map);
    }
  }, [home, ready]);

  // Focus goes back to the cell's pin; if that pin is now inside a bubble (or was rebuilt), to the map.
  function focusPinOrMap(key) {
    const pin = entriesRef.current.get(key)?.marker.getElement();
    if (pin?.isConnected) pin.focus();
    else mapRef.current?.getContainer().focus();
  }

  const groups = useMemo(() => groupByCell(users), [users]);
  const selectedUsers = selectedKey ? groups.find((g) => g.key === selectedKey)?.users ?? null : null;
  const selectedDistance =
    selectedUsers && home ? distanceKm(home, { lat: selectedUsers[0].latitude, lng: selectedUsers[0].longitude }) : null;
  const status = ready
    ? pickStatus({ error, loading, loaded, count: users.length, filtered: activeFilters > 0 })
    : null;

  function closePanel() {
    const opener = panel === 'filters' ? filtersBtnRef.current : locationBtnRef.current;
    setPanel(null);
    opener?.focus();
  }

  const togglePanel = (name) => setPanel((open) => (open === name ? null : name));

  // Filters apply as they change; the refetch waits until a slider settles.
  function handleFiltersChange(next) {
    setFilters(next);
    filtersRef.current = next;
    clearTimeout(filterTimerRef.current);
    filterTimerRef.current = setTimeout(() => reloadRef.current?.(), FILTER_DEBOUNCE_MS);
  }

  function handleLocationSaved(result) {
    if (result?.latitude == null || result?.longitude == null) return;
    const pos = { lat: result.latitude, lng: result.longitude };
    homeRef.current = pos;
    setHome(pos);
    setLocationLabel(result.location_label ?? null);
    setPanel(null);
    invalidateRef.current?.();
    if (mapRef.current) moveTo(mapRef.current, pos, HOME_ZOOM);
  }

  function handleRecenter() {
    const map = mapRef.current;
    if (map && home) moveTo(map, home, Math.max(map.getZoom(), HOME_ZOOM));
  }

  function handleCloseCard() {
    setSelectedKey(null);
    focusPinOrMap(selectedKey);
  }

  return (
    <div className="map-page">
      <h1 className="map-sr-only mobile-only">People near you</h1>
      <div ref={containerRef} className="map-canvas" aria-label="Map of people nearby" />

      {!ready && (
        <div className="map-loading">
          <CupLoading>Loading map…</CupLoading>
        </div>
      )}

      <div className="map-status-slot" aria-live="polite">
        {status && (
          <div className={`map-status map-status--${status.tone}`} role={status.tone === 'error' ? 'alert' : undefined}>
            {status.tone === 'loading' && <span className="map-spinner" aria-hidden="true" />}
            <span>{status.text}</span>
            {status.action === 'zoom' && zoom > MIN_ZOOM && (
              <button type="button" className="map-status-action" onClick={() => mapRef.current?.zoomOut(2)}>
                Zoom out
              </button>
            )}
            {status.action === 'clear' && (
              <button type="button" className="map-status-action" onClick={() => handleFiltersChange(NO_MAP_FILTERS)}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {ready && (
        <div className="map-controls" role="group" aria-label="Map controls">
          <button type="button" className="map-ctl" onClick={() => mapRef.current?.zoomIn()}
            disabled={zoom >= MAX_ZOOM} aria-label="Zoom in">
            <Plus size={20} />
          </button>
          <button type="button" className="map-ctl" onClick={() => mapRef.current?.zoomOut()}
            disabled={zoom <= MIN_ZOOM} aria-label="Zoom out">
            <Minus size={20} />
          </button>
          {home && (
            <button type="button" className="map-ctl" onClick={handleRecenter} aria-label="Back to my location">
              <LocateFixed size={20} />
            </button>
          )}
          <button
            ref={filtersBtnRef}
            type="button"
            className={`map-ctl${panel === 'filters' || activeFilters > 0 ? ' is-active' : ''}`}
            onClick={() => togglePanel('filters')}
            aria-label={`Filters${activeFilters ? `, ${activeFilters} active` : ''}`}
            aria-expanded={panel === 'filters'}
          >
            <SlidersHorizontal size={19} />
            {activeFilters > 0 && <span className="map-ctl-count" aria-hidden="true">{activeFilters}</span>}
          </button>
          <button
            ref={locationBtnRef}
            type="button"
            className={`map-ctl${panel === 'location' ? ' is-active' : ''}`}
            onClick={() => togglePanel('location')}
            aria-label="Set my location"
            aria-expanded={panel === 'location'}
          >
            <MapPin size={20} />
          </button>
        </div>
      )}

      {panel === 'filters' && (
        <MapFilters filters={filters} activeCount={activeFilters} onChange={handleFiltersChange} onClose={closePanel} />
      )}

      {panel === 'location' && (
        <section className="map-panel" role="dialog" aria-label="Set your location">
          <div className="map-panel-head">
            <b>{home ? 'Update your location' : 'Set your location to centre the map on you'}</b>
            <button type="button" className="map-icon-btn" onClick={closePanel} aria-label="Close">
              <X size={16} />
            </button>
          </div>
          <p className="map-panel-note">
            Others only ever see you within a ~2 km area, never your exact position.
          </p>
          <LocationPicker locationLabel={locationLabel} onSaved={handleLocationSaved} />
        </section>
      )}

      {selectedUsers && (
        <MapCard ref={cardRef} users={selectedUsers} distanceKm={selectedDistance} onClose={handleCloseCard} />
      )}
    </div>
  );
}
