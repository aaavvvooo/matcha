"""index user_profiles by position for the map's bounding-box query (B3.8)

GET /profiles/map filters on the grid-snapped cell centre, which no index can serve. The query
now also ranges over the raw latitude/longitude (half a cell wider than the box) so this index
narrows the candidates first; the snapped test still decides who is returned.

Revision ID: 5e8b2d7c1a93
Revises: 7d1f4c2a9b60
Create Date: 2026-12-02 12:00:00
"""
from typing import Sequence, Union

from alembic import op

revision: str = "5e8b2d7c1a93"
down_revision: Union[str, None] = "7d1f4c2a9b60"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(
        "ix_user_profiles_position",
        "user_profiles",
        ["latitude", "longitude"],
        unique=False,
        postgresql_where="latitude IS NOT NULL AND longitude IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_index("ix_user_profiles_position", table_name="user_profiles")
