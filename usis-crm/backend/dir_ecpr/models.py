"""
Data models and database schema for DIR eCPR operations.
"""
from dataclasses import dataclass, asdict
from datetime import date, datetime
from typing import Optional, List
from decimal import Decimal


@dataclass
class ContractorInfo:
    """Contractor information for DIR eCPR submission."""
    name: str  # Max 56 chars
    fein: str  # 9-digit FEIN or SSN
    pwcr_number: str  # 10-digit or 'NA'
    license_type: str  # CSLB, PL, or OTHER
    license_num: str  # Max 56 chars
    street: str  # Max 40 chars
    city: str  # Max 25 chars
    state: str  # 2-char state code
    zip_code: str  # 5-digit ZIP
    insurance_num: str  # Max 40 chars or 'NA'
    email: str  # Valid email format
    contractor_id: Optional[int] = None  # Internal DB ID


@dataclass
class ProjectInfo:
    """Project information for DIR eCPR submission."""
    project_id: str  # DLSE project identification (mandatory)
    contract_agency: str  # Agency in direct contract with
    awarding_body_id: Optional[str] = None  # Public entity owner ID
    project_num: Optional[str] = None  # Project number from awarding body
    contract_id: Optional[str] = None  # Contract ID from awarding body
    project_db_id: Optional[int] = None  # Internal DB ID


@dataclass
class EmployeePayroll:
    """Employee payroll record for a week."""
    name: str  # Full legal name
    ssn: str  # 9-digit SSN (stored encrypted)
    address_street: str
    address_city: str
    address_state: str
    address_zip: str
    work_classification: str  # Must match DIR classification exactly
    withholding_exemptions: int  # 0-99
    
    # Hours by type (decimal, 2 decimals max)
    daily_straight_hours: List[Decimal]  # 7 days
    daily_overtime_hours: List[Decimal]
    daily_doubletime_hours: List[Decimal]
    
    # Pay rates (hourly)
    hourly_rate_straight: Decimal
    hourly_rate_overtime: Decimal
    hourly_rate_doubletime: Decimal
    
    # Gross pay
    gross_this_project: Decimal
    gross_all_work: Decimal
    
    # Deductions & contributions
    fed_tax: Decimal
    fica: Decimal
    state_tax: Decimal
    sdi: Decimal
    sui: Decimal
    other_deductions: Decimal
    fringe_contributions: Decimal  # Pension, health, etc.
    
    # Payment info
    net_wage_paid_week: Decimal
    check_num: str  # Check number or CASH or transaction ID
    
    notes: Optional[str] = None  # Optional supplemental info
    employee_db_id: Optional[int] = None


@dataclass
class PayrollSubmission:
    """Certified payroll submission record."""
    project_id: int  # Internal project FK
    contractor_id: int  # Internal contractor FK
    week_ending: date
    statement_of_np: bool  # Non-performance flag
    employees: List[EmployeePayroll]
    
    # System-assigned (read-only)
    payroll_num: Optional[int] = None  # Auto-incremented by DIR
    amendment_num: Optional[int] = None  # Auto-incremented by DIR
    
    # Metadata
    submission_db_id: Optional[int] = None
    created_at: Optional[datetime] = None
    submitted_at: Optional[datetime] = None
    dir_confirmation_num: Optional[str] = None  # Receipt from DIR


@dataclass
class PayrollItemMapping:
    """Maps QuickBooks payroll items/classifications to DIR work classifications."""
    qb_item_code: str  # QB Payroll Item or Class code
    qb_item_name: str
    dir_work_classification: str  # Must match DIR classification exactly
    contractor_id: Optional[int] = None  # If null, applies to all contractors
    mapping_id: Optional[int] = None


class ValidationError(Exception):
    """Raised when payroll data fails validation."""
    pass


class XMLGenerationError(Exception):
    """Raised when XML generation fails."""
    pass
