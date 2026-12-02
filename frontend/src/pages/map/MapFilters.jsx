import { X } from 'lucide-react';
import Chip from '../../components/ui/Chip';
import AgeRange from '../../components/filters/AgeRange';
import FameRange from '../../components/filters/FameRange';
import { NO_MAP_FILTERS } from './mapUtils';

/**
 * Filters for the people on the map, applied as they change (the page debounces the refetch).
 * Reuses browse's filter controls so both pages filter the same way.
 * @param {{ filters: import('./mapUtils').MapFilters, activeCount: number,
 *   onChange: (f: import('./mapUtils').MapFilters) => void, onClose: () => void }} props
 */
function MapFilters({ filters, activeCount, onChange, onClose }) {
  return (
    <section className="map-panel map-panel--filters" role="dialog" aria-label="Filter people on the map">
      <div className="map-panel-head">
        <b>Filters</b>
        <button type="button" className="map-icon-btn" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>
      <div>
        <Chip
          label="Online now"
          active={filters.online}
          aria-pressed={filters.online}
          onClick={() => onChange({ ...filters, online: !filters.online })}
        />
      </div>
      <AgeRange
        min={filters.minAge}
        max={filters.maxAge}
        onChange={({ min, max }) => onChange({ ...filters, minAge: min, maxAge: max })}
      />
      <FameRange
        min={filters.minFame}
        max={filters.maxFame}
        onChange={({ min, max }) => onChange({ ...filters, minFame: min, maxFame: max })}
      />
      {activeCount > 0 && (
        <button type="button" className="map-text-btn" onClick={() => onChange(NO_MAP_FILTERS)}>
          Clear filters
        </button>
      )}
    </section>
  );
}

export default MapFilters;
