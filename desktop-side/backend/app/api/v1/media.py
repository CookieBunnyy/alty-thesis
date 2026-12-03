"""Property images with OpenCV quality analysis: photos, architect's
perspectives, floor plans and amenity pictures (from the developer's
materials). The Administrator manages every listing's images; a seller
manages the images of the listings assigned to them."""

import hashlib
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import MANAGEMENT_ROLES, SELLER, canonical_role, get_company_user, get_current_user
from app.models.listing_assignment import ListingAssignment
from app.models.media import PropertyMedia
from app.models.property_listing import PropertyListing
from app.models.user import User
from app.services.audit import record_audit
from app.services.document_storage import (
    StorageError,
    UnsupportedFileError,
    delete_file,
    detect_file_kind,
    read_file,
    store_file,
)
from app.services.media_analysis import THRESHOLDS, analyze_image
from app.services.media_response import media_response

router = APIRouter(prefix="/media", tags=["Media"])
KINDS = ("PHOTO", "PERSPECTIVE", "FLOOR_PLAN", "AMENITY", "VIDEO")
KIND_PATTERN = "^(PHOTO|PERSPECTIVE|FLOOR_PLAN|AMENITY|VIDEO)$"
VIDEO_TYPES = {
    ".mp4": (b"ftyp", "video/mp4"),
    ".webm": (b"\x1a\x45\xdf\xa3", "video/webm"),
}


def _detect_video_type(filename: str, content: bytes) -> tuple[str, str] | None:
    extension = Path(filename).suffix.casefold()
    expected = VIDEO_TYPES.get(extension)
    if expected is None:
        return None
    signature, mime_type = expected
    valid = content[4:8] == signature if extension == ".mp4" else content.startswith(signature)
    return (extension, mime_type) if valid else None


def _may_manage(db: Session, user: User, listing_id: int) -> None:
    """Management manages every listing's images; a seller only those of the
    listings assigned to them. Raises 403 otherwise."""
    role = canonical_role(user.role)
    if role in MANAGEMENT_ROLES:
        return
    if role == SELLER and user.agent_id and db.scalar(select(ListingAssignment.id).where(
            ListingAssignment.listing_id == listing_id, ListingAssignment.agent_id == user.agent_id,
            ListingAssignment.removed_at.is_(None))):
        return
    raise HTTPException(status_code=403, detail="You can only manage the images of your own listings")


def _may_view(db: Session, user: User, listing_id: int) -> None:
    if canonical_role(user.role) == SELLER:
        _may_manage(db, user, listing_id)
    else:
        get_company_user(user)


def _serialize(media: PropertyMedia) -> dict:
    return {
        "id": media.id,
        "listing_id": media.listing_id,
        "media_kind": media.media_kind,
        "caption": media.caption,
        "file_name": media.file_name,
        "mime_type": media.mime_type,
        "file_size": media.file_size,
        "width": media.width,
        "height": media.height,
        "orientation": media.orientation,
        "blur_score": media.blur_score,
        "brightness": media.brightness,
        "contrast": media.contrast,
        "quality_status": media.quality_status,
        "quality_issues": media.quality_issues,
        "created_at": media.created_at,
        "file_url": f"/api/v1/media/{media.id}/file",
    }


@router.get("/thresholds")
def get_thresholds(_user: User = Depends(get_company_user)):
    return {**THRESHOLDS, "note": "Quality analysis only; room/feature recognition is not performed."}


@router.get("")
def list_media(listing_id: int | None = None, quality_status: str | None = None,
               db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if listing_id is None:
        get_company_user(user)
    else:
        _may_view(db, user, listing_id)
    statement = select(PropertyMedia).order_by(PropertyMedia.created_at.desc())
    if listing_id is not None:
        statement = statement.where(PropertyMedia.listing_id == listing_id)
    if quality_status:
        statement = statement.where(PropertyMedia.quality_status == quality_status.upper())
    return [_serialize(item) for item in db.execute(statement).scalars()]


@router.get("/summary")
def media_summary(db: Session = Depends(get_db), _user: User = Depends(get_company_user)):
    rows = db.execute(
        select(PropertyMedia.quality_status, func.count()).group_by(PropertyMedia.quality_status)
    ).all()
    counts = {str(status): int(count) for status, count in rows}
    listings_with_media = db.scalar(select(func.count(func.distinct(PropertyMedia.listing_id)))) or 0
    return {"total": sum(counts.values()), "by_quality": counts,
            "listings_with_media": int(listings_with_media)}


@router.post("/properties/{listing_id}", status_code=201)
def upload_media(listing_id: int, file: UploadFile = File(...),
                 media_kind: str = Form(default="PHOTO", alias="kind", pattern=KIND_PATTERN),
                 caption: str | None = Form(default=None, max_length=160),
                 db: Session = Depends(get_db), actor: User = Depends(get_current_user)):
    listing = db.get(PropertyListing, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Property listing not found")
    _may_manage(db, actor, listing_id)
    caption = (caption or "").strip() or None
    if media_kind == "AMENITY" and not caption:
        raise HTTPException(status_code=422, detail="Name the amenity shown (e.g. Swimming pool)")
    name = (file.filename or "").replace("\\", "/").split("/")[-1].strip()[:255]
    content = file.file.read(settings.MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The selected file is empty")
    if len(content) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Files must be {settings.MAX_UPLOAD_MB} MB or smaller")
    if media_kind == "VIDEO":
        video_type = _detect_video_type(name, content)
        if video_type is None:
            raise HTTPException(status_code=415, detail="Upload a valid MP4 or WebM video")
        extension, mime_type = video_type
        image_report = None
    else:
        try:
            kind = detect_file_kind(name, content)
        except UnsupportedFileError as exc:
            raise HTTPException(status_code=415, detail=str(exc)) from exc
        if kind.source_format != "IMAGE":
            raise HTTPException(status_code=415, detail="Property media must be an image")
        extension, mime_type = kind.extension, kind.mime_type
        image_report = analyze_image(content, media_kind)

    file_hash = hashlib.sha256(content).hexdigest()
    existing = db.execute(select(PropertyMedia).where(
        PropertyMedia.listing_id == listing_id, PropertyMedia.file_hash == file_hash
    )).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail={"message": "This file is already attached",
                                                     "existing": jsonable_encoder(_serialize(existing))})

    storage_path = f"property-{listing_id}/{uuid.uuid4().hex}{extension}"
    try:
        bucket = store_file("media", storage_path, content, mime_type)
    except StorageError as exc:
        raise HTTPException(status_code=502, detail={"message": "The media could not be stored",
                                                     "stage": "STORAGE", "reason": str(exc)}) from exc
    media = PropertyMedia(
        listing_id=listing_id, file_name=name or f"media{extension}", storage_path=storage_path,
        storage_bucket=bucket, mime_type=mime_type, file_size=len(content), file_hash=file_hash,
        width=image_report.width if image_report else None,
        height=image_report.height if image_report else None,
        orientation=image_report.orientation if image_report else None,
        blur_score=image_report.blur_score if image_report else None,
        brightness=image_report.brightness if image_report else None,
        contrast=image_report.contrast if image_report else None,
        quality_status=image_report.status if image_report else "NOT_APPLICABLE",
        quality_issues=image_report.issues if image_report else [],
        uploaded_by=actor.id, media_kind=media_kind, caption=caption,
    )
    db.add(media)
    db.flush()
    record_audit(db, "MEDIA_UPLOADED", actor=actor, entity_type="property_media", entity_id=media.id,
                 details={"listing_id": listing_id, "kind": media_kind,
                          "quality_status": media.quality_status, "issues": media.quality_issues})
    db.commit()
    db.refresh(media)
    return _serialize(media)


class MediaEdit(BaseModel):
    caption: str | None = Field(default=None, max_length=160)
    kind: str | None = Field(default=None, pattern=KIND_PATTERN)


@router.patch("/{media_id}")
def edit_media(media_id: int, payload: MediaEdit, db: Session = Depends(get_db),
               actor: User = Depends(get_current_user)):
    """Change an image's caption or what it shows."""
    media = db.get(PropertyMedia, media_id)
    if media is None:
        raise HTTPException(status_code=404, detail="Media not found")
    _may_manage(db, actor, media.listing_id)
    values = payload.model_dump(exclude_unset=True)
    if "caption" in values:
        media.caption = (values["caption"] or "").strip() or None
    if values.get("kind"):
        media.media_kind = values["kind"]
    if media.media_kind == "AMENITY" and not media.caption:
        raise HTTPException(status_code=422, detail="Name the amenity shown (e.g. Swimming pool)")
    record_audit(db, "MEDIA_UPDATED", actor=actor, entity_type="property_media", entity_id=media_id,
                 details={"listing_id": media.listing_id, "kind": media.media_kind, "caption": media.caption})
    db.commit()
    db.refresh(media)
    return _serialize(media)


@router.get("/{media_id}/file")
def get_media_file(media_id: int, request: Request, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    media = db.get(PropertyMedia, media_id)
    if media is None:
        raise HTTPException(status_code=404, detail="Media not found")
    _may_view(db, user, media.listing_id)
    try:
        content = read_file(media.storage_bucket, media.storage_path)
    except StorageError as exc:
        raise HTTPException(status_code=502, detail="The media file is currently unavailable") from exc
    return media_response(content, media.mime_type, request.headers.get("range"))


@router.delete("/{media_id}", status_code=204)
def delete_media(media_id: int, db: Session = Depends(get_db), actor: User = Depends(get_current_user)):
    media = db.get(PropertyMedia, media_id)
    if media is None:
        raise HTTPException(status_code=404, detail="Media not found")
    _may_manage(db, actor, media.listing_id)
    try:
        delete_file(media.storage_bucket, media.storage_path)
    except StorageError as exc:
        raise HTTPException(status_code=502, detail=f"Could not delete the stored image: {exc}") from exc
    record_audit(db, "MEDIA_DELETED", actor=actor, entity_type="property_media", entity_id=media_id,
                 details={"listing_id": media.listing_id, "file_name": media.file_name})
    db.delete(media)
    db.commit()
    return Response(status_code=204)


@router.get("/listing/{listing_id}/count")
def count_listing_media(listing_id: int, db: Session = Depends(get_db),
                        _user: User = Depends(get_company_user)):
    total = db.scalar(select(func.count(PropertyMedia.id)).where(PropertyMedia.listing_id == listing_id))
    return {"listing_id": listing_id, "total": int(total or 0)}

