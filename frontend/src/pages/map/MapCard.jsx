import { Link } from 'react-router-dom';
import { ChevronRight, X } from 'lucide-react';
import Avatar from '../../components/ui/Avatar';

function rowMeta(u) {
  const parts = [`${Math.round(u.fame_rating)} fame`, u.is_online ? 'online' : 'offline'];
  if (u.shared_tags > 0) parts.push(`${u.shared_tags} shared interest${u.shared_tags > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

/**
 * People in one grid cell. Everyone in a cell shares its centre, so the distance is said once,
 * in the header. Each row is one link to the profile.
 * @param {{ users: object[], distanceKm: number | null, onClose: () => void, ref?: import('react').Ref<HTMLElement> }} props
 */
function MapCard({ users, distanceKm, onClose, ref }) {
  const count = `${users.length} ${users.length === 1 ? 'person' : 'people'} in this area`;
  return (
    <section ref={ref} className="map-card" aria-label="People in this area" tabIndex={-1}>
      <div className="map-card-head">
        <p className="map-card-title">
          {count}
          {distanceKm != null && <span className="map-card-distance"> · ~{distanceKm} km from you</span>}
        </p>
        <button type="button" className="map-icon-btn" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>
      <ul className="map-card-list">
        {users.map((u) => (
          <li key={u.user_id}>
            <Link to={`/profile/${u.user_id}`} className="map-card-row">
              <Avatar name={u.first_name} src={u.photo_url} size={52} online={u.is_online} />
              <span className="map-card-info">
                <span className="map-card-name">
                  {u.first_name}{u.age != null ? `, ${u.age}` : ''}
                </span>
                <span className="map-card-meta">{rowMeta(u)}</span>
              </span>
              <ChevronRight size={18} className="map-card-arrow" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default MapCard;
