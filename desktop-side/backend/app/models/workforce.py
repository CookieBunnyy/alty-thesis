"""Agent recruitment and periodic agent assessments (ALTY only)."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

# Applicant pipeline, in order. REJECTED and WITHDRAWN close an application.
APPLICANT_STAGES = ("APPLIED", "SCREENING", "INTERVIEW", "APPROVED", "ONBOARDED")
APPLICANT_CLOSED = ("REJECTED", "WITHDRAWN")
APPLICANT_STATUSES = APPLICANT_STAGES + APPLICANT_CLOSED
APPLICANT_SOURCES = ("REFERRAL", "WALK_IN", "ONLINE", "JOB_FAIR", "SOCIAL_MEDIA", "OTHER")

# Assessment criteria, each scored 1-5.
ASSESSMENT_CRITERIA = ("sales_performance", "client_satisfaction", "documentation_compliance",
                       "product_knowledge", "teamwork")


class AgentApplicant(Base):
    """Someone applying to become an Abellar Realty agent."""

    __tablename__ = "agent_applicants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    birthday: Mapped[date | None] = mapped_column(Date, nullable=True)
    place_of_birth: Mapped[str | None] = mapped_column(String(255), nullable=True)
    civil_status: Mapped[str | None] = mapped_column(String(60), nullable=True)
    nationality: Mapped[str | None] = mapped_column(String(100), nullable=True)
    religion: Mapped[str | None] = mapped_column(String(100), nullable=True)
    spouse_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    mother_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    father_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    elementary: Mapped[str | None] = mapped_column(String(255), nullable=True)
    high_school: Mapped[str | None] = mapped_column(String(255), nullable=True)
    college: Mapped[str | None] = mapped_column(String(255), nullable=True)
    will_work_full_time: Mapped[bool | None] = mapped_column(nullable=True)
    has_real_estate_experience: Mapped[bool | None] = mapped_column(nullable=True)
    work_experience: Mapped[str | None] = mapped_column(Text, nullable=True)
    references_info: Mapped[str | None] = mapped_column(Text, nullable=True)
    printed_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    signed_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Who recruited the applicant: a seller in ALTY, or a name when not in ALTY.
    recruiter_agent_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agents.agent_id", ondelete="SET NULL"), nullable=True, index=True)
    recruiter_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    unit_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Legacy declaration retained for existing applicant records.
    not_bound_to_other_broker: Mapped[bool | None] = mapped_column(nullable=True)
    declaration_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    # The unit / team (linked to the branches table when it matches one).
    branch_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True)
    desired_designation: Mapped[str | None] = mapped_column(String(60), nullable=True)
    source: Mapped[str | None] = mapped_column(String(30), nullable=True)
    experience_years: Mapped[float | None] = mapped_column(Numeric(4, 1), nullable=True)
    has_license: Mapped[bool] = mapped_column(default=False, nullable=False)
    license_number: Mapped[str | None] = mapped_column(String(60), nullable=True)
    screening_score: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 0-100
    interview_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="APPLIED", index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    # [{"status", "at", "by", "note"}], oldest first.
    history: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    agent_id: Mapped[str | None] = mapped_column(
        String(32), ForeignKey("agents.agent_id", ondelete="SET NULL"), nullable=True)
    created_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow,
                                                 onupdate=datetime.utcnow)


class ApplicantForm(Base):
    """A photo or scan of the recruitment form the applicant filled in,
    uploaded by the Filing Manager (or the Administrator). One per page."""

    __tablename__ = "applicant_forms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    applicant_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("agent_applicants.id", ondelete="CASCADE"), nullable=False, index=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    bucket: Mapped[str] = mapped_column(String(120), nullable=False)
    path: Mapped[str] = mapped_column(String(300), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    uploaded_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)


class AgentAssessment(Base):
    """A periodic evaluation of an agent: scored criteria plus the recorded
    figures for the period, so the score can be checked later."""

    __tablename__ = "agent_assessments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agent_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("agents.agent_id", ondelete="CASCADE"), nullable=False, index=True)
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)
    scores: Mapped[dict] = mapped_column(JSON, nullable=False)        # criterion -> 1..5
    overall: Mapped[float] = mapped_column(Numeric(3, 2), nullable=False)
    rating: Mapped[str] = mapped_column(String(40), nullable=False)
    recommendation: Mapped[str | None] = mapped_column(String(60), nullable=True)
    kpis: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)  # recorded figures
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    assessed_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)
