from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

# Interview 2: listings show whether the unit is ready for occupancy or
# pre-selling, and which financing the developer accepts.
PROPERTY_STATUSES = ("RFO", "PRE_SELLING")
FINANCING_OPTIONS = ("BANK", "PAGIBIG", "IN_HOUSE", "SSS", "CASH")

PropertyStatus = Literal[
    "AVAILABLE",
    "RESERVED",
    "SOLD",
    "ON_HOLD",
    "UNAVAILABLE",
]


class PropertyListingCreate(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    category: str = Field(min_length=1, max_length=100)
    price_total: Decimal | None = Field(
        default=None, ge=0, max_digits=14, decimal_places=2
    )
    initial_dp: Decimal | None = Field(
        default=None, ge=0, max_digits=14, decimal_places=2
    )
    monthly_rate: Decimal | None = Field(
        default=None, ge=0, max_digits=14, decimal_places=2
    )
    num_bedrooms: int | None = Field(default=None, ge=0)
    num_bathrooms: int | None = Field(default=None, ge=0)
    layout_type: str | None = Field(default=None, max_length=255)
    village_name: str | None = Field(default=None, max_length=255)
    lat: Decimal | None = Field(
        default=None, ge=-90, le=90, max_digits=10, decimal_places=6
    )
    lng: Decimal | None = Field(
        default=None, ge=-180, le=180, max_digits=10, decimal_places=6
    )
    photos: list[str] = Field(default_factory=list)
    amenity_list: dict | list | None = None
    other_amenities: str | None = Field(default=None, max_length=2000)
    nearby_places: dict | list | None = None
    details: str | None = None
    nearby_establishments: dict | list | None = None
    has_balcony: bool = False
    has_kitchen: bool = False
    has_backyard: bool = False
    has_garage: bool = False
    garage_spaces: int = Field(default=0, ge=0)
    lot_area_sqm: Decimal | None = Field(default=None, gt=0, le=100_000_000, max_digits=14, decimal_places=2)
    branch_id: int | None = None

    model_config = ConfigDict(extra="forbid")

    @field_validator("title", "category")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value


class PropertyListingResponse(BaseModel):
    listing_id: int
    external_listing_id: str | None = None

    title: str | None = None
    category: str | None = None

    price_total: float | None = None
    initial_dp: float | None = None
    monthly_rate: float | None = None

    num_bedrooms: int | None = None
    num_bathrooms: int | None = None

    layout_type: str | None = None
    village_name: str | None = None

    lat: float | None = None
    lng: float | None = None

    photos: list[str] | None = None

    amenity_list: dict | list | None = None
    other_amenities: str | None = Field(default=None, max_length=2000)
    nearby_places: dict | list | None = None

    details: str | None = None
    nearby_establishments: dict | list | None = None

    has_balcony: bool | None = None
    has_kitchen: bool | None = None
    has_backyard: bool | None = None
    has_garage: bool | None = None

    garage_spaces: int | None = None
    lot_area_sqm: float | None = None
    boundary: dict | None = None
    boundary_measurements: dict | None = None
    media_ids: list[int] = Field(default_factory=list)
    video_ids: list[int] = Field(default_factory=list)
    branch_id: int | None = None
    project_name: str | None = None
    floor_area_sqm: float | None = None
    property_status: str | None = None
    financing_options: list[str] | None = None
    reservation_fee: float | None = None
    equity_terms_months: int | None = None
    marketing_status: str = "DRAFT"
    marketing_approved_by: str | None = None
    marketing_approved_at: datetime | None = None
    boundary_updated_at: datetime | None = None
    boundary_updated_by: str | None = None
    status: PropertyStatus = "AVAILABLE"

    sync_status: str
    last_synced_at: datetime | None = None
    created_at: datetime | None = None
    status_changed_at: datetime | None = None
    partner_id: int | None = None  # developer / partner (ALTY only)

    model_config = ConfigDict(from_attributes=True)


class PropertyListingUpdate(BaseModel):
    """Partial management edit. RESERVED/SOLD are rejected by the endpoint:
    those statuses come from reservation and sale documents."""

    title: str | None = Field(default=None, min_length=1, max_length=500)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    price_total: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    initial_dp: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    monthly_rate: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    # Why an open reservation is being cancelled when a RESERVED property is
    # set back to AVAILABLE / ON_HOLD / UNAVAILABLE (not a listing field).
    cancellation_reason: str | None = Field(default=None, max_length=1000)
    num_bedrooms: int | None = Field(default=None, ge=0)
    num_bathrooms: int | None = Field(default=None, ge=0)
    layout_type: str | None = Field(default=None, max_length=255)
    village_name: str | None = Field(default=None, max_length=255)
    lat: Decimal | None = Field(default=None, ge=-90, le=90, max_digits=10, decimal_places=6)
    lng: Decimal | None = Field(default=None, ge=-180, le=180, max_digits=10, decimal_places=6)
    photos: list[str] | None = None
    amenity_list: dict | list | None = None
    other_amenities: str | None = Field(default=None, max_length=2000)
    nearby_places: dict | list | None = None
    details: str | None = None
    nearby_establishments: dict | list | None = None
    has_balcony: bool | None = None
    has_kitchen: bool | None = None
    has_backyard: bool | None = None
    has_garage: bool | None = None
    garage_spaces: int | None = Field(default=None, ge=0)
    lot_area_sqm: Decimal | None = Field(default=None, gt=0, le=100_000_000, max_digits=14, decimal_places=2)
    branch_id: int | None = None
    project_name: str | None = Field(default=None, max_length=200)
    floor_area_sqm: Decimal | None = Field(default=None, gt=0, le=10_000_000, max_digits=14, decimal_places=2)
    status: str | None = None
    partner_id: int | None = None
    property_status: str | None = None
    financing_options: list[str] | None = None
    reservation_fee: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    equity_terms_months: int | None = Field(default=None, ge=1, le=120)

    @field_validator("property_status")
    @classmethod
    def known_property_status(cls, value):
        if value is None or not str(value).strip():
            return None
        value = str(value).strip().upper().replace("-", "_").replace(" ", "_")
        value = {"PRESELLING": "PRE_SELLING", "READY_FOR_OCCUPANCY": "RFO"}.get(value, value)
        if value not in PROPERTY_STATUSES:
            raise ValueError(f"Property status must be one of: {', '.join(PROPERTY_STATUSES)}")
        return value

    @field_validator("financing_options")
    @classmethod
    def known_financing(cls, value):
        if value is None:
            return None
        out = []
        for item in value:
            code = str(item).strip().upper().replace("-", "").replace(" ", "_")
            code = {"PAG_IBIG": "PAGIBIG", "INHOUSE": "IN_HOUSE"}.get(code, code)
            if code not in FINANCING_OPTIONS:
                raise ValueError(f"Financing must be among: {', '.join(FINANCING_OPTIONS)}")
            if code not in out:
                out.append(code)
        return out

    model_config = ConfigDict(extra="forbid")


class PropertyListingCreate(BaseModel):
    """A listing added in the Management System (Administrator or Seller).
    The developer it belongs to is required: Abellar markets developers'
    properties."""

    title: str = Field(min_length=1, max_length=500)
    category: str = Field(min_length=1, max_length=100)
    partner_id: int
    project_name: str | None = Field(default=None, max_length=200)
    price_total: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    initial_dp: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    monthly_rate: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    num_bedrooms: int | None = Field(default=None, ge=0)
    num_bathrooms: int | None = Field(default=None, ge=0)
    layout_type: str | None = Field(default=None, max_length=255)
    village_name: str | None = Field(default=None, max_length=255)
    lat: Decimal | None = Field(default=None, ge=-90, le=90, max_digits=10, decimal_places=6)
    lng: Decimal | None = Field(default=None, ge=-180, le=180, max_digits=10, decimal_places=6)
    amenity_list: list[str] | None = None
    other_amenities: str | None = Field(default=None, max_length=2000)
    details: str | None = None
    has_balcony: bool | None = None
    has_kitchen: bool | None = None
    has_backyard: bool | None = None
    has_garage: bool | None = None
    garage_spaces: int | None = Field(default=None, ge=0)
    lot_area_sqm: Decimal | None = Field(default=None, gt=0, le=100_000_000, max_digits=14, decimal_places=2)
    floor_area_sqm: Decimal | None = Field(default=None, gt=0, le=10_000_000, max_digits=14, decimal_places=2)
    branch_id: int | None = None
    property_status: str | None = None
    financing_options: list[str] | None = None
    reservation_fee: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    equity_terms_months: int | None = Field(default=None, ge=1, le=120)

    @field_validator("property_status")
    @classmethod
    def known_property_status(cls, value):
        if value is None or not str(value).strip():
            return None
        value = str(value).strip().upper().replace("-", "_").replace(" ", "_")
        value = {"PRESELLING": "PRE_SELLING", "READY_FOR_OCCUPANCY": "RFO"}.get(value, value)
        if value not in PROPERTY_STATUSES:
            raise ValueError(f"Property status must be one of: {', '.join(PROPERTY_STATUSES)}")
        return value

    @field_validator("financing_options")
    @classmethod
    def known_financing(cls, value):
        if value is None:
            return None
        out = []
        for item in value:
            code = str(item).strip().upper().replace("-", "").replace(" ", "_")
            code = {"PAG_IBIG": "PAGIBIG", "INHOUSE": "IN_HOUSE"}.get(code, code)
            if code not in FINANCING_OPTIONS:
                raise ValueError(f"Financing must be among: {', '.join(FINANCING_OPTIONS)}")
            if code not in out:
                out.append(code)
        return out

    model_config = ConfigDict(extra="forbid")


class BoundaryInput(BaseModel):
    """A lot outline drawn on the map (GeoJSON Polygon geometry)."""
    model_config = ConfigDict(extra="forbid")

    geometry: dict
    use_as_lot_area: bool = False


class PropertyListingStatusSummary(BaseModel):
    available: int
    reserved: int
    sold: int
    on_hold: int
    unavailable: int
    total: int