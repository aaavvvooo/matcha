from sqlalchemy import CheckConstraint, Column, Index, Integer, String, Float, DateTime, ForeignKey, text
from sqlalchemy.sql import func
from application.database import Base


class UserProfile(Base):
    __tablename__ = "user_profiles"
    __table_args__ = (
        CheckConstraint(
            "gender IN ('Man', 'Woman', 'Non-binary', 'Other')", name="ck_user_profiles_gender"
        ),
        CheckConstraint(
            "sexual_orientation IN ('Heterosexual', 'Homosexual', 'Bisexual', 'Other')",
            name="ck_user_profiles_sexual_orientation",
        ),
        # Map bounding-box pre-filter (B3.8); see discovery_repo.find_in_bounds.
        Index(
            "ix_user_profiles_position",
            "latitude",
            "longitude",
            postgresql_where=text("latitude IS NOT NULL AND longitude IS NOT NULL"),
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id"), unique=True, index=True, nullable=False
    )
    bio = Column(String, nullable=True)
    birth_date = Column(DateTime(timezone=True), nullable=True)
    gender = Column(String, nullable=True)
    sexual_orientation = Column(String, nullable=True)
    profile_picture_id = Column(Integer, ForeignKey("photos.id"), nullable=True)
    fame_rating = Column(Float, default=0, server_default="0")
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    location_label = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())
