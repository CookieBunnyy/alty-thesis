"""Store the fields from the Sales Associate application form.

Revision ID: 20261204_0028
Revises: 20261119_0027
Create Date: 2026-12-04
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261204_0028"
down_revision: Union[str, None] = "20261119_0027"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.add_column("agent_applicants", sa.Column("place_of_birth", sa.String(255), nullable=True))
    op.add_column("agent_applicants", sa.Column("civil_status", sa.String(60), nullable=True))
    op.add_column("agent_applicants", sa.Column("nationality", sa.String(100), nullable=True))
    op.add_column("agent_applicants", sa.Column("religion", sa.String(100), nullable=True))
    op.add_column("agent_applicants", sa.Column("spouse_name", sa.String(200), nullable=True))
    op.add_column("agent_applicants", sa.Column("mother_name", sa.String(200), nullable=True))
    op.add_column("agent_applicants", sa.Column("father_name", sa.String(200), nullable=True))
    op.add_column("agent_applicants", sa.Column("elementary", sa.String(255), nullable=True))
    op.add_column("agent_applicants", sa.Column("high_school", sa.String(255), nullable=True))
    op.add_column("agent_applicants", sa.Column("college", sa.String(255), nullable=True))
    op.add_column("agent_applicants", sa.Column("will_work_full_time", sa.Boolean(), nullable=True))
    op.add_column("agent_applicants", sa.Column("has_real_estate_experience", sa.Boolean(), nullable=True))
    op.add_column("agent_applicants", sa.Column("work_experience", sa.Text(), nullable=True))
    op.add_column("agent_applicants", sa.Column("references_info", sa.Text(), nullable=True))
    op.add_column("agent_applicants", sa.Column("printed_name", sa.String(200), nullable=True))
    op.add_column("agent_applicants", sa.Column("signed_on", sa.Date(), nullable=True))
    op.add_column("agent_applicants", sa.Column("unit_name", sa.String(200), nullable=True))


def downgrade() -> None:
    for column in ("unit_name", "signed_on", "printed_name", "references_info", "work_experience",
                   "has_real_estate_experience", "will_work_full_time", "college", "high_school",
                   "elementary", "father_name", "mother_name", "spouse_name", "religion", "nationality",
                   "civil_status", "place_of_birth"):
        op.drop_column("agent_applicants", column)
