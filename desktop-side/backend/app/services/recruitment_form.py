"""Read an applicant's details from a photo or scan of the recruitment form.

The form's rows ("Full name  Patricia Anne Lim") are found by their labels;
OCR often drops the spaces ("Dateofbirth", "AndreaVillanueva"), so labels are
matched letter by letter and names are compared without spaces. The
recruiter and unit are matched to the sellers and teams recorded in ALTY.

Nothing is invented: a detail that isn't on the form is left out, and answers
marked by checkboxes are left for a person to confirm.
"""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Agent
from app.models.branch import Branch
from app.services.document_extraction import parse_date

# field -> printed labels (longest first is decided below).
LABELS: dict[str, tuple[str, ...]] = {
    "full_name": ("full name", "name of applicant", "applicant name", "applicant's name", "complete name", "name"),
    "birthday": ("date of birth", "birth date", "birthday", "birthdate"),
    "address": ("home address", "present address", "complete address", "address"),
    "phone_number": ("mobile number", "mobile no", "cellphone number", "contact number", "contact no", "phone number",
                     "telephone number", "telephone no", "telephone", "tel no"),
    "email": ("email address", "e-mail address", "email", "e-mail"),
    "place_of_birth": ("place of birth", "birthplace"),
    "civil_status": ("civil status", "marital status"),
    "nationality": ("nationality",),
    "religion": ("religion",),
    "spouse_name": ("spouse's name", "spouse name"),
    "mother_name": ("mother's name", "mother name"),
    "father_name": ("father's name", "father name"),
    "elementary": ("elementary school", "elementary"),
    "high_school": ("high school",),
    "college": ("college",),
    "will_work_full_time": ("will you be working as a full time agent", "will you work full time"),
    "has_real_estate_experience": ("have you had any experience in real estate selling",
                                   "real estate selling experience"),
    "work_experience": ("work experience",),
    "references_info": ("references",),
    "recruiter": ("recruited by", "referred by", "recruiter", "sponsor"),
    "team": ("team / cluster", "team/cluster", "team", "cluster", "unit"),
    "printed_name": ("printed name and signature", "printed name signature", "printed name"),
    "signed_on": ("date signed", "date"),
}
MULTILINE_FIELDS = {"work_experience", "references_info"}


def _pattern(label: str) -> re.Pattern:
    """Letters of the label with anything (or nothing) between them, at the start of a line."""
    letters = [re.escape(ch) for ch in label.casefold() if ch.isalnum()]
    return re.compile(r"^\s*" + r"[^a-z0-9]*".join(letters) + r"[\s:?.\-]*(?P<value>.*)$", re.IGNORECASE)


_PATTERNS = sorted(((field, label, _pattern(label)) for field, labels in LABELS.items() for label in labels),
                   key=lambda item: -len(item[1]))


def _letters(text: str | None) -> str:
    return re.sub(r"[^a-z]", "", (text or "").casefold())


def _spaced(text: str) -> str:
    """'March14,1996' -> 'March 14, 1996'; '1year' -> '1 year'."""
    text = re.sub(r"([A-Za-z])(\d)", r"\1 \2", text)
    text = re.sub(r"(\d)([A-Za-z])", r"\1 \2", text)
    return re.sub(r",(?=\S)", ", ", text).strip()


def raw_rows(text: str) -> dict[str, str]:
    """The first value found for each field."""
    found: dict[str, str] = {}
    lines = [line.strip() for line in text.splitlines()]

    def label_of(line: str):
        for field, _label, pattern in _PATTERNS:
            match = pattern.match(line)
            if match:
                return field, match.group("value").strip()
        return None

    for index, line in enumerate(lines):
        parsed = label_of(line)
        if parsed is None:
            continue
        field, value = parsed
        if field in MULTILINE_FIELDS:
            parts = [value] if value else []
            following_index = index + 1
            while following_index < len(lines) and lines[following_index]:
                following = label_of(lines[following_index])
                if following is not None:
                    break
                parts.append(lines[following_index])
                following_index += 1
            value = "\n".join(parts).strip()
        # A PDF puts the written value on its own line, right after the label.
        # ("Team Pinyas" starts like a label but has a value, so it is the value.)
        elif not value and index + 1 < len(lines) and lines[index + 1]:
            following = label_of(lines[index + 1])
            if following is None or following[1]:
                value = lines[index + 1]
        if value:
            found.setdefault(field, value)
    return found


def read_form(db: Session, text: str) -> dict:
    """{"fields": values in the applicant form's format, "found": the
    fields read, "notes": what a person should still check}."""
    rows = raw_rows(text)
    fields: dict = {}
    notes: list[str] = []
    if rows.get("full_name"):
        fields["full_name"] = " ".join(rows["full_name"].split())
    if rows.get("birthday"):
        try:
            fields["birthday"] = parse_date(_spaced(rows["birthday"])).date().isoformat()
        except (ValueError, OverflowError):
            notes.append("The date of birth couldn't be read; enter it from the form.")
    if rows.get("address"):
        fields["address"] = " ".join(rows["address"].split())
    for field in ("place_of_birth", "civil_status", "nationality", "religion", "spouse_name", "mother_name",
                  "father_name", "elementary", "high_school", "college", "work_experience", "references_info",
                  "printed_name"):
        if rows.get(field):
            fields[field] = "\n".join(_spaced(line) for line in rows[field].splitlines() if line.strip())
    if rows.get("signed_on"):
        try:
            fields["signed_on"] = parse_date(_spaced(rows["signed_on"])).date().isoformat()
        except (ValueError, OverflowError):
            notes.append("The signature date couldn't be read; enter it from the form.")
    if rows.get("phone_number"):
        digits = re.sub(r"[^\d+]", "", rows["phone_number"])
        if len(re.sub(r"\D", "", digits)) >= 7:
            fields["phone_number"] = digits
    if rows.get("email"):
        email = re.sub(r"\s+", "", rows["email"]).strip(".,;")
        if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            fields["email"] = email.lower()
    if rows.get("recruiter"):
        wanted = _letters(rows["recruiter"])
        agent = next((a for a in db.execute(select(Agent)).scalars() if _letters(a.full_name) == wanted), None)
        fields["recruiter_name"] = _spaced(rows["recruiter"])
        if agent is not None:
            fields["recruiter_agent_id"] = agent.agent_id
        else:
            notes.append("The recruiter isn't a seller in ALTY under that name; check the spelling.")
    if rows.get("team"):
        fields["unit_name"] = _spaced(rows["team"])
        wanted = _letters(rows["team"])
        team = next((b for b in db.execute(select(Branch)).scalars()
                     if _letters(b.name) == wanted or _letters(b.name).endswith(wanted) or wanted.endswith(_letters(b.name))), None)
        if team is not None:
            fields["branch_id"] = team.id
        else:
            notes.append(f"No unit named “{rows['team']}” is set up; choose the unit yourself.")
    if rows.get("will_work_full_time") or rows.get("has_real_estate_experience"):
        notes.append("Confirm the full-time and real-estate experience answers from the marked boxes.")
    if fields:
        notes.append("Check every detail against the completed form before saving.")
    return {"fields": fields, "found": sorted(fields), "notes": notes}

