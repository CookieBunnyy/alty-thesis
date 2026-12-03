from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class PropertyListing(Base):
    __tablename__ = "property_listings"

    # Original ID from Supabase listings table
    listing_id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True,
        index=True,
    )

    external_listing_id: Mapped[str | None] = mapped_column(
        String(120), nullable=True, unique=True, index=True
    )

    title: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )

    category: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    price_total: Mapped[float | None] = mapped_column(
        Numeric(14, 2),
        nullable=True,
    )

    initial_dp: Mapped[float | None] = mapped_column(
        Numeric(14, 2),
        nullable=True,
    )

    monthly_rate: Mapped[float | None] = mapped_column(
        Numeric(14, 2),
        nullable=True,
    )

    num_bedrooms: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    num_bathrooms: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    layout_type: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    village_name: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    lat: Mapped[float | None] = mapped_column(
        Numeric(10, 6),
        nullable=True,
    )

    lng: Mapped[float | None] = mapped_column(
        Numeric(10, 6),
        nullable=True,
    )

    photos: Mapped[list[str] | None] = mapped_column(
        ARRAY(Text),
        nullable=True,
    )

    amenity_list: Mapped[dict | list | None] = mapped_column(
        JSONB,
        nullable=True,
    )

    nearby_places: Mapped[dict | list | None] = mapped_column(
        JSONB,
        nullable=True,
    )

    details: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    nearby_establishments: Mapped[dict | list | None] = mapped_column(
        JSONB,
        nullable=True,
    )

    has_balcony: Mapped[bool | None] = mapped_column(
        Boolean,
        nullable=True,
    )

    has_kitchen: Mapped[bool | None] = mapped_column(
        Boolean,
        nullable=True,
    )

    has_backyard: Mapped[bool | None] = mapped_column(
        Boolean,
        nullable=True,
    )

    has_garage: Mapped[bool | None] = mapped_column(
        Boolean,
        nullable=True,
    )

    garage_spaces: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    # The lot's size in square metres (shown as m² or hectares).
    lot_area_sqm: Mapped[float | None] = mapped_column(
        Numeric(14, 2),
        nullable=True,
    )

    # The lot's outline as a GeoJSON Polygon drawn by staff (see
    # services/lot_geometry.py); measurements are calculated from it.
    boundary: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    boundary_updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    boundary_updated_by: Mapped[str | None] = mapped_column(String(200), nullable=True)

    @property
    def boundary_measurements(self) -> dict | None:
        """Area, perimeter and side lengths estimated from the boundary."""
        from app.services.lot_geometry import measure

        return measure(self.boundary)

    # Photos uploaded in Digital Preview (property_media), oldest first.
    uploaded_media: Mapped[list["PropertyMedia"]] = relationship(  # noqa: F821
        "PropertyMedia", order_by="PropertyMedia.created_at", lazy="selectin", viewonly=True,
    )

    @property
    def media_ids(self) -> list[int]:
        """Uploaded photos that passed the quality check (shown on the listing)."""
        return [m.id for m in self.uploaded_media
                if m.quality_status in ("GOOD", "ACCEPTABLE") and m.media_kind in ("PHOTO", "PERSPECTIVE")]

    @property
    def video_ids(self) -> list[int]:
        """Uploaded property videos, shown on the public listing."""
        return [m.id for m in self.uploaded_media if m.media_kind == "VIDEO"]

    status: Mapped[str] = mapped_column(
        String(20),
        default="AVAILABLE",
        server_default="AVAILABLE",
        nullable=False,
        index=True,
    )

    # Local synchronization metadata
    sync_status: Mapped[str] = mapped_column(
        String(30),
        default="PENDING",
        nullable=False,
    )

    last_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        nullable=True,
    )

    # Lifecycle timestamps (NULL for rows that predate tracking).
    created_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        nullable=True,
    )

    updated_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=True,
    )

    status_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime,
        nullable=True,
    )
    # Developer / partner of this listing (kept in ALTY; not a Supabase column).
    partner_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("partners.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    # The branch that handles this listing (ALTY only).
    branch_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    # Accredited-listing details (ALTY only). Abellar markets developers'
    # properties; a listing is shown publicly only once approved for marketing,
    # which needs the developer's verified accreditation (services/accreditation.py).
    project_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # The staff account that added the listing in the Management System (a
    # seller may keep editing their own listing until it is approved).
    submitted_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    floor_area_sqm: Mapped[float | None] = mapped_column(Numeric(14, 2), nullable=True)
    # Amenities outside the common list (amenity_list), as typed: "Other" in the dropdown.
    other_amenities: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Listing details Abellar shows (interview 2): RFO or pre-selling, the
    # financing accepted, and the sample computation's reservation fee and
    # equity terms (with price_total, initial_dp and monthly_rate).
    property_status: Mapped[str | None] = mapped_column(String(16), nullable=True)
    financing_options: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    reservation_fee: Mapped[float | None] = mapped_column(Numeric(14, 2), nullable=True)
    equity_terms_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    marketing_status: Mapped[str] = mapped_column(String(20), nullable=False, default="DRAFT",
                                                  server_default="DRAFT", index=True)
    marketing_approved_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    marketing_approved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)