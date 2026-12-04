"""Agent recruitment: applicants moving through screening and interviews to
onboarding. Onboarding creates the agent record.

The Filing Manager records applicants and uploads photos / scans of the
recruitment form they filled in; moving an applicant through the stages,
onboarding and deleting stay with the Administrator.
"""

import re
import uuid
from datetime import date, datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import SELLER, get_company_user, get_password_hash, require_management
from app.models.agent import DESIGNATIONS, Agent
from app.models.branch import Branch
from app.models.user import User
from app.models.workforce import (APPLICANT_CLOSED, APPLICANT_SOURCES, APPLICANT_STAGES, APPLICANT_STATUSES,
                                  AgentApplicant, ApplicantForm)
from app.services.audit import record_audit
from app.services.document_extraction import ExtractionError, extract_text
from app.services.document_storage import (StorageError, UnsupportedFileError, delete_file, detect_file_kind,
                                           read_file, store_file)
from app.services.recruitment_form import read_form
from app.services.cloud_sync import try_push_pending

router = APIRouter(prefix="/recruitment", tags=["Recruitment"])
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# Which stage can follow which (closing is allowed from any open stage).
NEXT = {"APPLIED": "SCREENING", "SCREENING": "INTERVIEW", "INTERVIEW": "APPROVED"}


class ApplicantInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=255)
    phone_number: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=500)
    birthday: date | None = None
    place_of_birth: str | None = Field(default=None, max_length=255)
    civil_status: str | None = Field(default=None, max_length=60)
    nationality: str | None = Field(default=None, max_length=100)
    religion: str | None = Field(default=None, max_length=100)
    spouse_name: str | None = Field(default=None, max_length=200)
    mother_name: str | None = Field(default=None, max_length=200)
    father_name: str | None = Field(default=None, max_length=200)
    elementary: str | None = Field(default=None, max_length=255)
    high_school: str | None = Field(default=None, max_length=255)
    college: str | None = Field(default=None, max_length=255)
    will_work_full_time: bool | None = None
    has_real_estate_experience: bool | None = None
    work_experience: str | None = Field(default=None, max_length=5000)
    references_info: str | None = Field(default=None, max_length=5000)
    printed_name: str | None = Field(default=None, max_length=200)
    signed_on: date | None = None
    recruiter_agent_id: str | None = Field(default=None, max_length=32)
    recruiter_name: str | None = Field(default=None, max_length=200)
    unit_name: str | None = Field(default=None, max_length=200)
    not_bound_to_other_broker: bool | None = None
    declaration_date: date | None = None
    branch_id: int | None = None
    desired_designation: str | None = None
    source: str | None = None
    experience_years: float | None = Field(default=None, ge=0, le=60)
    has_license: bool | None = None
    license_number: str | None = Field(default=None, max_length=60)
    screening_score: int | None = Field(default=None, ge=0, le=100)
    interview_on: date | None = None
    notes: str | None = None

    @field_validator("full_name", "email", "phone_number", "address", "place_of_birth", "civil_status",
                     "nationality", "religion", "spouse_name", "mother_name", "father_name", "elementary",
                     "high_school", "college", "work_experience", "references_info", "printed_name",
                     "desired_designation", "source", "license_number", "notes", "recruiter_agent_id",
                     "recruiter_name", "unit_name", mode="before")
    @classmethod
    def blank_is_none(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        if value is not None and not EMAIL.match(value):
            raise ValueError("Enter a valid email address")
        return value

    @field_validator("desired_designation")
    @classmethod
    def known_designation(cls, value):
        if value is not None and value not in DESIGNATIONS:
            raise ValueError(f"Designation must be one of: {', '.join(DESIGNATIONS)}")
        return value

    @field_validator("source")
    @classmethod
    def known_source(cls, value):
        if value is not None and value.upper() not in APPLICANT_SOURCES:
            raise ValueError(f"Source must be one of: {', '.join(APPLICANT_SOURCES)}")
        return value.upper() if value else value


class StageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("status")
    @classmethod
    def known_status(cls, value):
        value = value.strip().upper()
        if value not in APPLICANT_STATUSES or value == "ONBOARDED":
            raise ValueError("Use the Onboard action to onboard an approved applicant")
        return value


class SellerAccountInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=3, max_length=100)
    password: str = Field(min_length=8, max_length=128)
    email: str | None = Field(default=None, max_length=254)


class OnboardInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    designation: str | None = None
    branch_id: int | None = None
    work_area: str | None = Field(default=None, max_length=255)
    hired_on: date | None = None
    # Optionally create the seller's own login, linked to the new seller record.
    account: SellerAccountInput | None = None

    @field_validator("designation")
    @classmethod
    def known_designation(cls, value):
        if value is not None and value not in DESIGNATIONS:
            raise ValueError(f"Designation must be one of: {', '.join(DESIGNATIONS)}")
        return value


def _form(form: ApplicantForm) -> dict:
    return {"id": form.id, "file_name": form.file_name, "mime_type": form.mime_type, "size_bytes": form.size_bytes,
            "uploaded_by": form.uploaded_by, "uploaded_at": form.uploaded_at,
            "url": f"/api/v1/recruitment/applicants/{form.applicant_id}/forms/{form.id}"}


def _forms_by_applicant(db: Session, applicant_ids: list[int] | None = None) -> dict[int, list[dict]]:
    statement = select(ApplicantForm).order_by(ApplicantForm.uploaded_at, ApplicantForm.id)
    if applicant_ids is not None:
        statement = statement.where(ApplicantForm.applicant_id.in_(applicant_ids))
    found: dict[int, list[dict]] = {}
    for form in db.execute(statement).scalars():
        found.setdefault(form.applicant_id, []).append(_form(form))
    return found


def _serialize(applicant: AgentApplicant, branches: dict[int, str], recruiters: dict[str, str] | None = None,
               forms: list[dict] | None = None) -> dict:
    recruiters = recruiters or {}
    return {
        "id": applicant.id, "full_name": applicant.full_name, "email": applicant.email,
        "phone_number": applicant.phone_number, "address": applicant.address, "birthday": applicant.birthday,
        "place_of_birth": applicant.place_of_birth, "civil_status": applicant.civil_status,
        "nationality": applicant.nationality, "religion": applicant.religion, "spouse_name": applicant.spouse_name,
        "mother_name": applicant.mother_name, "father_name": applicant.father_name, "elementary": applicant.elementary,
        "high_school": applicant.high_school, "college": applicant.college,
        "will_work_full_time": applicant.will_work_full_time,
        "has_real_estate_experience": applicant.has_real_estate_experience,
        "work_experience": applicant.work_experience, "references_info": applicant.references_info,
        "printed_name": applicant.printed_name, "signed_on": applicant.signed_on,
        "recruiter_agent_id": applicant.recruiter_agent_id,
        "recruiter_name": applicant.recruiter_name or recruiters.get(applicant.recruiter_agent_id),
        "unit_name": applicant.unit_name,
        "not_bound_to_other_broker": applicant.not_bound_to_other_broker,
        "declaration_date": applicant.declaration_date,
        "branch_id": applicant.branch_id, "branch_name": branches.get(applicant.branch_id),
        "desired_designation": applicant.desired_designation, "source": applicant.source,
        "experience_years": float(applicant.experience_years) if applicant.experience_years is not None else None,
        "has_license": applicant.has_license, "license_number": applicant.license_number,
        "screening_score": applicant.screening_score, "interview_on": applicant.interview_on,
        "status": applicant.status, "notes": applicant.notes, "history": applicant.history or [],
        "agent_id": applicant.agent_id, "created_by": applicant.created_by,
        "created_at": applicant.created_at, "updated_at": applicant.updated_at,
        "forms": forms or [],
    }


def _one(db: Session, applicant: AgentApplicant) -> dict:
    return _serialize(applicant, _branch_names(db), _recruiter_names(db),
                      _forms_by_applicant(db, [applicant.id]).get(applicant.id))


def _branch_names(db: Session) -> dict[int, str]:
    return dict(db.execute(select(Branch.id, Branch.name)).all())


def _applicant_or_404(db: Session, applicant_id: int) -> AgentApplicant:
    applicant = db.get(AgentApplicant, applicant_id)
    if applicant is None:
        raise HTTPException(status_code=404, detail="Applicant not found")
    return applicant


def _recruiter_names(db: Session) -> dict[str, str]:
    return dict(db.execute(select(Agent.agent_id, Agent.full_name)).all())


def _check_recruiter(db: Session, agent_id: str | None) -> None:
    if agent_id is not None and db.get(Agent, agent_id) is None:
        raise HTTPException(status_code=422, detail="That recruiter isn't a seller in ALTY")


def _check_branch(db: Session, branch_id: int | None) -> None:
    if branch_id is not None and db.get(Branch, branch_id) is None:
        raise HTTPException(status_code=422, detail="That branch doesn't exist")


def _log(applicant: AgentApplicant, status: str, actor: User, note: str | None = None) -> None:
    applicant.history = [*(applicant.history or []), {
        "status": status, "at": datetime.utcnow().isoformat(timespec="seconds"),
        "by": actor.full_name or actor.username, "note": note}]


def next_agent_id(db: Session) -> str:
    """AGT-0001 style, one above the highest number in use."""
    highest = 0
    for (agent_id,) in db.execute(select(Agent.agent_id)).all():
        match = re.fullmatch(r"AGT-(\d+)", agent_id or "")
        if match:
            highest = max(highest, int(match.group(1)))
    return f"AGT-{highest + 1:04d}"


@router.get("/applicants")
def list_applicants(db: Session = Depends(get_db), _user: User = Depends(get_company_user)):
    names = _branch_names(db)
    rows = db.execute(select(AgentApplicant).order_by(AgentApplicant.created_at.desc())).scalars()
    recruiters = _recruiter_names(db)
    forms = _forms_by_applicant(db)
    return [_serialize(a, names, recruiters, forms.get(a.id)) for a in rows]


@router.get("/summary")
def recruitment_summary(db: Session = Depends(get_db), _user: User = Depends(get_company_user)):
    counts = dict(db.execute(select(AgentApplicant.status, func.count()).group_by(AgentApplicant.status)).all())
    total = sum(counts.values())
    onboarded = counts.get("ONBOARDED", 0)
    decided = onboarded + counts.get("APPROVED", 0) + counts.get("REJECTED", 0)
    return {"by_status": {status: int(counts.get(status, 0)) for status in APPLICANT_STATUSES},
            "total": int(total), "open": int(sum(counts.get(s, 0) for s in APPLICANT_STAGES[:4])),
            "acceptance_rate": round((onboarded + counts.get("APPROVED", 0)) / decided * 100, 1) if decided else None,
            "stages": APPLICANT_STAGES, "closed": APPLICANT_CLOSED, "sources": APPLICANT_SOURCES,
            "designations": DESIGNATIONS}


@router.post("/applicants", status_code=201)
def create_applicant(payload: ApplicantInput, db: Session = Depends(get_db),
                     actor: User = Depends(get_company_user)):
    if not payload.full_name:
        raise HTTPException(status_code=422, detail="Enter the applicant's name")
    _check_branch(db, payload.branch_id)
    _check_recruiter(db, payload.recruiter_agent_id)
    values = payload.model_dump()
    values["has_license"] = bool(values["has_license"])
    applicant = AgentApplicant(**values, status="APPLIED", history=[],
                               created_by=actor.full_name or actor.username)
    _log(applicant, "APPLIED", actor, "Application recorded")
    db.add(applicant)
    db.flush()
    record_audit(db, "APPLICANT_CREATED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                 details={"name": applicant.full_name})
    db.commit()
    return _one(db, applicant)


@router.put("/applicants/{applicant_id}")
def update_applicant(applicant_id: int, payload: ApplicantInput, db: Session = Depends(get_db),
                     actor: User = Depends(get_company_user)):
    applicant = _applicant_or_404(db, applicant_id)
    values = payload.model_dump(exclude_unset=True)
    if "full_name" in values and not values["full_name"]:
        raise HTTPException(status_code=422, detail="The name can't be empty")
    _check_branch(db, values.get("branch_id"))
    _check_recruiter(db, values.get("recruiter_agent_id"))
    if "has_license" in values:
        values["has_license"] = bool(values["has_license"])
    changes = {}
    for field, value in values.items():
        if getattr(applicant, field) != value:
            changes[field] = {"from": getattr(applicant, field), "to": value}
            setattr(applicant, field, value)
    if changes:
        record_audit(db, "APPLICANT_UPDATED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                     details=changes)
    db.commit()
    return _one(db, applicant)


@router.post("/applicants/{applicant_id}/stage")
def move_applicant(applicant_id: int, payload: StageInput, db: Session = Depends(get_db),
                   actor: User = Depends(require_management)):
    """Advance to the next stage, or close (rejected / withdrawn)."""
    applicant = _applicant_or_404(db, applicant_id)
    if applicant.status in APPLICANT_CLOSED or applicant.status == "ONBOARDED":
        raise HTTPException(status_code=409, detail="This application is already closed")
    target = payload.status
    if target not in APPLICANT_CLOSED and NEXT.get(applicant.status) != target:
        raise HTTPException(status_code=409, detail=f"From {applicant.status} the next stage is "
                                                    f"{NEXT.get(applicant.status, 'onboarding')}")
    if target == "REJECTED" and not payload.note:
        raise HTTPException(status_code=422, detail="Give a reason for rejecting the applicant")
    previous = applicant.status
    applicant.status = target
    _log(applicant, target, actor, payload.note)
    record_audit(db, "APPLICANT_STAGE_CHANGED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                 details={"from": previous, "to": target, "note": payload.note})
    db.commit()
    return _one(db, applicant)


@router.post("/applicants/{applicant_id}/onboard")
def onboard_applicant(applicant_id: int, payload: OnboardInput, db: Session = Depends(get_db),
                      actor: User = Depends(require_management)):
    """Create the agent record for an approved applicant."""
    applicant = _applicant_or_404(db, applicant_id)
    if applicant.status != "APPROVED":
        raise HTTPException(status_code=409, detail="Only approved applicants can be onboarded")
    branch_id = payload.branch_id if payload.branch_id is not None else applicant.branch_id
    _check_branch(db, branch_id)
    agent = Agent(agent_id=next_agent_id(db), full_name=applicant.full_name, phone_number=applicant.phone_number,
                  agent_location=applicant.address, status="ACTIVE", sync_status="PENDING",
                  branch_id=branch_id, designation=payload.designation or applicant.desired_designation or "Trainee Agent",
                  work_area=payload.work_area, hired_on=payload.hired_on or date.today(),
                  recruited_by_agent_id=applicant.recruiter_agent_id, recruiter_name=applicant.recruiter_name)
    db.add(agent)
    db.flush()
    account = None
    if payload.account is not None:
        account = _create_seller_account(db, agent, applicant, payload.account)
    applicant.status = "ONBOARDED"
    applicant.agent_id = agent.agent_id
    _log(applicant, "ONBOARDED", actor, f"Agent record {agent.agent_id} created")
    record_audit(db, "APPLICANT_ONBOARDED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                 details={"agent_id": agent.agent_id, "name": agent.full_name})
    db.commit()
    try_push_pending(db)
    return {**_one(db, applicant),
            "agent": {"agent_id": agent.agent_id, "full_name": agent.full_name},
            "account": {"username": account.username} if account else None}


def _create_seller_account(db: Session, agent: Agent, applicant: AgentApplicant, data: SellerAccountInput) -> User:
    """The seller's own login (role Seller), linked to their seller record."""
    username = data.username.strip()
    if db.scalar(select(User.id).where(func.lower(User.username) == username.lower())):
        raise HTTPException(status_code=409, detail="That username is already taken")
    email = (data.email or applicant.email or "").strip().lower() or None
    if email and not EMAIL.match(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    if email and db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise HTTPException(status_code=409, detail="Another account already uses that email")
    user = User(username=username, full_name=agent.full_name, role=SELLER, agent_id=agent.agent_id, email=email,
                password_hash=get_password_hash(data.password), is_active=True)
    db.add(user)
    db.flush()
    return user


@router.delete("/applicants/{applicant_id}", status_code=204)
def delete_applicant(applicant_id: int, db: Session = Depends(get_db), actor: User = Depends(require_management)):
    applicant = _applicant_or_404(db, applicant_id)
    if applicant.status == "ONBOARDED":
        raise HTTPException(status_code=409, detail="Onboarded applicants are kept as the agent's hiring record")
    record_audit(db, "APPLICANT_DELETED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                 details={"name": applicant.full_name, "status": applicant.status})
    # The form rows go with the applicant (ON DELETE CASCADE); the stored files are removed after.
    stored = [(form.bucket, form.path) for form in
              db.execute(select(ApplicantForm).where(ApplicantForm.applicant_id == applicant.id)).scalars()]
    db.delete(applicant)
    db.commit()
    for bucket, path in stored:
        try:
            delete_file(bucket, path)
        except StorageError:
            pass


# The recruitment form the applicant filled in: photos or scans, one per page.

@router.post("/applicants/{applicant_id}/forms", status_code=201)
def upload_form(applicant_id: int, file: UploadFile = File(...), db: Session = Depends(get_db),
                actor: User = Depends(get_company_user)):
    applicant = _applicant_or_404(db, applicant_id)
    name = (file.filename or "").replace("\\", "/").split("/")[-1].strip()[:255] or "recruitment-form"
    content = file.file.read(settings.MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The selected file is empty")
    if len(content) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Files must be {settings.MAX_UPLOAD_MB} MB or smaller")
    try:
        kind = detect_file_kind(name, content)
    except UnsupportedFileError as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    if kind.source_format not in ("IMAGE", "PDF"):
        raise HTTPException(status_code=415, detail="Upload a photo or a PDF scan of the recruitment form")
    path = f"recruitment/{applicant.id}-{uuid.uuid4().hex}{kind.extension}"
    try:
        bucket = store_file("documents", path, content, kind.mime_type)
    except StorageError as exc:
        raise HTTPException(status_code=502, detail="The file could not be stored") from exc
    form = ApplicantForm(applicant_id=applicant.id, file_name=name, bucket=bucket, path=path,
                         mime_type=kind.mime_type, size_bytes=len(content),
                         uploaded_by=actor.full_name or actor.username)
    db.add(form)
    db.flush()
    _log(applicant, applicant.status, actor, f"Recruitment form uploaded ({name})")
    record_audit(db, "APPLICANT_FORM_UPLOADED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                 details={"file_name": name, "form_id": form.id})
    db.commit()
    return _one(db, applicant)


def _upload_bytes(file: UploadFile) -> tuple[str, bytes]:
    name = (file.filename or "").replace("\\", "/").split("/")[-1].strip()[:255] or "recruitment-form"
    content = file.file.read(settings.MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The selected file is empty")
    if len(content) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Files must be {settings.MAX_UPLOAD_MB} MB or smaller")
    return name, content


def _form_text(name: str, content: bytes) -> str:
    try:
        kind = detect_file_kind(name, content)
        return extract_text(kind.source_format, content).text
    except UnsupportedFileError as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    except ExtractionError as exc:
        raise HTTPException(status_code=422, detail=f"The form couldn't be read: {exc}") from exc


@router.post("/forms/read")
def read_recruitment_form(file: UploadFile = File(...), db: Session = Depends(get_db),
                          _user: User = Depends(get_company_user)):
    """The applicant's details read from a photo or scan of the recruitment
    form, to fill the New applicant form. Nothing is saved."""
    name, content = _upload_bytes(file)
    return read_form(db, _form_text(name, content))


# Filled from the form only when the applicant record has nothing there yet.
FILLABLE = ("full_name", "birthday", "address", "phone_number", "email", "place_of_birth", "civil_status",
            "nationality", "religion", "spouse_name", "mother_name", "father_name", "elementary", "high_school",
            "college", "will_work_full_time", "has_real_estate_experience", "work_experience", "references_info",
            "printed_name", "signed_on", "recruiter_agent_id", "recruiter_name", "unit_name", "branch_id")


@router.post("/applicants/{applicant_id}/fill-from-forms")
def fill_from_forms(applicant_id: int, db: Session = Depends(get_db), actor: User = Depends(get_company_user)):
    """Read the uploaded form pages and fill the details the record doesn't have yet."""
    applicant = _applicant_or_404(db, applicant_id)
    forms = db.execute(select(ApplicantForm).where(ApplicantForm.applicant_id == applicant.id)
                       .order_by(ApplicantForm.uploaded_at, ApplicantForm.id)).scalars().all()
    if not forms:
        raise HTTPException(status_code=409, detail="Upload the recruitment form first")
    texts = []
    for form in forms:
        try:
            texts.append(_form_text(form.file_name, read_file(form.bucket, form.path)))
        except StorageError as exc:
            raise HTTPException(status_code=502, detail="The form file is currently unavailable") from exc
    result = read_form(db, "\n".join(texts))
    filled = {}
    for field in FILLABLE:
        value = result["fields"].get(field)
        if value is None:
            continue
        if field in ("birthday", "signed_on"):
            value = date.fromisoformat(value)
        current = getattr(applicant, field)
        empty = current in (None, "") or (field == "has_license" and current is False and value is True)
        if field == "recruiter_name" and applicant.recruiter_agent_id:
            empty = False
        if empty and current != value:
            setattr(applicant, field, value)
            filled[field] = str(value)
    if filled:
        _log(applicant, applicant.status, actor, "Details filled from the recruitment form")
        record_audit(db, "APPLICANT_FILLED_FROM_FORM", actor=actor, entity_type="agent_applicants",
                     entity_id=applicant.id, details=filled)
    db.commit()
    return {**_one(db, applicant), "filled": sorted(filled), "notes": result["notes"]}


def _form_or_404(db: Session, applicant_id: int, form_id: int) -> ApplicantForm:
    form = db.get(ApplicantForm, form_id)
    if form is None or form.applicant_id != applicant_id:
        raise HTTPException(status_code=404, detail="Recruitment form not found")
    return form


@router.get("/applicants/{applicant_id}/forms/{form_id}")
def get_form(applicant_id: int, form_id: int, db: Session = Depends(get_db), _user: User = Depends(get_company_user)):
    form = _form_or_404(db, applicant_id, form_id)
    try:
        content = read_file(form.bucket, form.path)
    except StorageError as exc:
        raise HTTPException(status_code=502, detail="The file is currently unavailable") from exc
    return Response(content=content, media_type=form.mime_type,
                    headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})


@router.delete("/applicants/{applicant_id}/forms/{form_id}")
def delete_form(applicant_id: int, form_id: int, db: Session = Depends(get_db),
                actor: User = Depends(get_company_user)):
    applicant = _applicant_or_404(db, applicant_id)
    form = _form_or_404(db, applicant_id, form_id)
    stored = (form.bucket, form.path)
    record_audit(db, "APPLICANT_FORM_DELETED", actor=actor, entity_type="agent_applicants", entity_id=applicant.id,
                 details={"file_name": form.file_name, "form_id": form.id})
    db.delete(form)
    db.commit()
    try:
        delete_file(*stored)
    except StorageError:
        pass
    return _one(db, applicant)
