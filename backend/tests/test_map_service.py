"""GET /profiles/map (B3.2, B3.8): box on the snapped cell centre, raw-coordinate pre-filter, filters."""
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from application.repository.discovery_repo import _cell_range
from application.schema.discovery_schemas import MapQuery
from application.service.discovery_service import DiscoveryService

# Yerevan-ish box; the 0.02 grid has cell centres at 40.20, 40.22, 44.50, 44.52 ...
BOX = dict(min_lat=40.20, max_lat=40.215, min_lng=44.49, max_lng=44.53)


async def _place(db, user_id: int, lat: float, lng: float) -> None:
    await db.execute("UPDATE user_profiles SET latitude = $2, longitude = $3 WHERE user_id = $1", user_id, lat, lng)


async def _viewer(db, make_user) -> int:
    viewer = await make_user("viewer")
    await _place(db, viewer, 40.18, 44.51)
    return viewer


async def _ids(db, viewer: int, **query) -> set[int]:
    users = await DiscoveryService(db).map_users(viewer, MapQuery(**{**BOX, **query}))
    return {u.user_id for u in users}


async def test_someone_whose_cell_centre_is_in_the_box_is_shown_even_if_their_raw_position_is_not(db, make_user):
    viewer = await _viewer(db, make_user)
    edge = await make_user("edge")
    await _place(db, edge, 40.1905, 44.51)  # snaps to 40.20, the box's south edge

    assert await _ids(db, viewer) == {edge}


async def test_someone_inside_the_box_whose_cell_centre_is_outside_is_not_shown(db, make_user):
    viewer = await _viewer(db, make_user)
    outside = await make_user("outside")
    await _place(db, outside, 40.211, 44.51)  # raw inside, snaps to 40.22 > max_lat

    assert await _ids(db, viewer) == set()


async def test_only_the_cell_centre_leaves_the_query(db, make_user):
    viewer = await _viewer(db, make_user)
    ann = await make_user("ann")
    await _place(db, ann, 40.2049, 44.5137)

    [user] = await DiscoveryService(db).map_users(viewer, MapQuery(**BOX))

    assert (user.user_id, user.latitude, user.longitude) == (ann, 40.2, 44.52)


async def test_online_only_hides_offline_people(db, make_user):
    viewer = await _viewer(db, make_user)
    online, offline = await make_user("online"), await make_user("offline")
    for uid in (online, offline):
        await _place(db, uid, 40.2, 44.51)
    await db.execute("UPDATE users SET is_online = TRUE WHERE id = $1", online)

    assert await _ids(db, viewer, online_only=True) == {online}
    assert await _ids(db, viewer) == {online, offline}


async def test_age_range_filters_by_age(db, make_user):
    viewer = await _viewer(db, make_user)
    young, old = await make_user("young"), await make_user("old")
    for uid, years in ((young, 22), (old, 45)):
        await _place(db, uid, 40.2, 44.51)
        await db.execute(
            "UPDATE user_profiles SET birth_date = (CURRENT_DATE - make_interval(years => $2))::date"
            " WHERE user_id = $1", uid, years,
        )

    assert await _ids(db, viewer, min_age=30) == {old}
    assert await _ids(db, viewer, max_age=30) == {young}
    assert await _ids(db, viewer, min_age=20, max_age=50) == {young, old}


async def test_min_fame_filters_by_fame(db, make_user):
    viewer = await _viewer(db, make_user)
    star, newcomer = await make_user("star"), await make_user("newcomer")
    for uid, fame in ((star, 60), (newcomer, 5)):
        await _place(db, uid, 40.2, 44.51)
        await db.execute("UPDATE user_profiles SET fame_rating = $2 WHERE user_id = $1", uid, fame)

    assert await _ids(db, viewer, min_fame=50) == {star}
    assert await _ids(db, viewer, max_fame=50) == {newcomer}


async def test_blocked_people_stay_hidden(db, make_user):
    viewer = await _viewer(db, make_user)
    blocked = await make_user("blocked")
    await _place(db, blocked, 40.2, 44.51)
    await db.execute("INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)", blocked, viewer)

    assert await _ids(db, viewer) == set()


async def test_an_empty_box_is_rejected(db, make_user):
    viewer = await _viewer(db, make_user)

    with pytest.raises(HTTPException) as err:
        await DiscoveryService(db).map_users(viewer, MapQuery(**{**BOX, "max_lat": BOX["min_lat"]}))

    assert err.value.status_code == 400


def test_the_index_range_depends_only_on_which_cells_the_box_covers():
    # Edges moved inside a cell give the same range, so query cost can't reveal a raw position.
    assert _cell_range(40.2001, 40.2399) == _cell_range(40.2099, 40.2201)
    lo, hi = _cell_range(40.20, 40.215)  # centres 40.20 only
    assert lo == pytest.approx(40.20 - 0.0101) and hi == pytest.approx(40.20 + 0.0101)


def test_inverted_ranges_are_rejected():
    with pytest.raises(ValidationError):
        MapQuery(**BOX, min_age=40, max_age=30)
    with pytest.raises(ValidationError):
        MapQuery(**BOX, min_fame=60, max_fame=10)


def test_fame_and_age_bounds_are_validated():
    with pytest.raises(ValidationError):
        MapQuery(**BOX, min_age=17)
    with pytest.raises(ValidationError):
        MapQuery(**BOX, min_fame=101)
