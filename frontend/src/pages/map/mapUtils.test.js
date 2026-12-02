import {
  NO_MAP_FILTERS,
  boxContains,
  boxFromBounds,
  cellSignature,
  countActiveFilters,
  distanceKm,
  filtersToParams,
  formatView,
  groupByCell,
  parseView,
} from './mapUtils';

describe('filtersToParams', () => {
  test('no filters send no parameters', () => {
    expect(filtersToParams(NO_MAP_FILTERS)).toEqual({});
  });

  test('set filters become API parameters', () => {
    const f = { online: true, minAge: '25', maxAge: '35', minFame: '10', maxFame: '90' };
    expect(filtersToParams(f)).toEqual({ online_only: true, min_age: 25, max_age: 35, min_fame: 10, max_fame: 90 });
  });

  test('bounds that filter nothing are left out', () => {
    expect(filtersToParams({ ...NO_MAP_FILTERS, minAge: '18', minFame: '0', maxFame: '100' })).toEqual({});
  });
});

describe('countActiveFilters', () => {
  test('counts online, the age range and the fame range once each', () => {
    expect(countActiveFilters(NO_MAP_FILTERS)).toBe(0);
    expect(countActiveFilters({ online: true, minAge: '25', maxAge: '35', minFame: '', maxFame: '80' })).toBe(3);
  });
});

const user = (over) => ({
  user_id: 1, first_name: 'A', latitude: 48.86, longitude: 2.34, is_online: false, shared_tags: 0, ...over,
});

describe('parseView', () => {
  test('reads a valid view from search params', () => {
    const view = parseView(new URLSearchParams('lat=48.8566&lng=2.3522&z=13'));
    expect(view).toEqual({ lat: 48.8566, lng: 2.3522, zoom: 13 });
  });

  test('returns null when any value is missing or not a number', () => {
    expect(parseView(new URLSearchParams('lat=48&lng=2'))).toBeNull();
    expect(parseView(new URLSearchParams('lat=abc&lng=2&z=10'))).toBeNull();
    expect(parseView(new URLSearchParams('lat=Infinity&lng=2&z=10'))).toBeNull();
  });

  test('clamps out-of-range values to the world and zoom limits', () => {
    const view = parseView(new URLSearchParams('lat=95&lng=-200&z=40'));
    expect(view).toEqual({ lat: 85, lng: -180, zoom: 19 });
    expect(parseView(new URLSearchParams('lat=0&lng=0&z=0')).zoom).toBe(2);
  });

  test('rounds a fractional zoom', () => {
    expect(parseView(new URLSearchParams('lat=0&lng=0&z=11.6')).zoom).toBe(12);
  });
});

describe('formatView', () => {
  test('writes 4-decimal coordinates and an integer zoom', () => {
    expect(formatView({ lat: 48.856612, lng: 2.352219 }, 13)).toEqual({ lat: '48.8566', lng: '2.3522', z: '13' });
  });
});

describe('boxFromBounds', () => {
  test('clamps to the world and rounds to 4 decimals', () => {
    const box = boxFromBounds({ south: -95.123456, north: 10.123456, west: -190, east: 20.000049 });
    expect(box).toEqual({ min_lat: -90, max_lat: 10.1235, min_lng: -180, max_lng: 20 });
  });

  test('returns null for an empty box', () => {
    expect(boxFromBounds({ south: 10, north: 10, west: 0, east: 5 })).toBeNull();
  });
});

describe('boxContains', () => {
  const outer = { min_lat: 0, max_lat: 10, min_lng: 0, max_lng: 10 };
  test('true when the inner box lies inside', () => {
    expect(boxContains(outer, { min_lat: 1, max_lat: 9, min_lng: 0, max_lng: 10 })).toBe(true);
  });
  test('false when the inner box crosses an edge', () => {
    expect(boxContains(outer, { min_lat: 1, max_lat: 11, min_lng: 0, max_lng: 10 })).toBe(false);
  });
  test('false when there is no outer box', () => {
    expect(boxContains(null, outer)).toBe(false);
  });
});

describe('groupByCell', () => {
  test('groups users sharing a cell, online first then by shared interests', () => {
    const users = [
      user({ user_id: 1, shared_tags: 5 }),
      user({ user_id: 2, is_online: true, shared_tags: 0 }),
      user({ user_id: 3, shared_tags: 9 }),
      user({ user_id: 4, latitude: 48.88 }),
    ];
    const groups = groupByCell(users);
    expect(groups).toHaveLength(2);
    expect(groups[0].key).toBe('48.86,2.34');
    expect(groups[0].users.map((u) => u.user_id)).toEqual([2, 3, 1]);
    expect(groups[1].users.map((u) => u.user_id)).toEqual([4]);
  });

  test('does not mutate the input', () => {
    const users = [user({ user_id: 1 }), user({ user_id: 2, is_online: true })];
    const copy = JSON.parse(JSON.stringify(users));
    groupByCell(users);
    expect(users).toEqual(copy);
  });
});

describe('cellSignature', () => {
  test('changes when someone comes online or the photo changes', () => {
    const a = [user({ user_id: 1 })];
    const b = [user({ user_id: 1, is_online: true })];
    const c = [user({ user_id: 1, photo_url: '/x.jpg' })];
    expect(cellSignature(a)).not.toBe(cellSignature(b));
    expect(cellSignature(a)).not.toBe(cellSignature(c));
    expect(cellSignature(a)).toBe(cellSignature([user({ user_id: 1 })]));
  });
});

describe('distanceKm', () => {
  test('Paris to London is about 344 km', () => {
    expect(distanceKm({ lat: 48.8566, lng: 2.3522 }, { lat: 51.5074, lng: -0.1278 })).toBe(344);
  });
  test('never reports less than 1 km', () => {
    expect(distanceKm({ lat: 48.8566, lng: 2.3522 }, { lat: 48.8566, lng: 2.3522 })).toBe(1);
  });
});
