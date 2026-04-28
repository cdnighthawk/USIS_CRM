"""
QuickBooks Data Extraction Layer
Handles extraction of payroll, time, employee, and job data from QB Desktop and QB Online.
"""

from typing import List, Dict, Optional, Tuple
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
import json
from abc import ABC, abstractmethod


@dataclass
class QBEmployee:
    """Employee data extracted from QuickBooks."""
    qb_id: str  # Employee ID in QB
    full_name: str
    ssn: str  # 9-digit SSN
    address_street: str
    address_city: str
    address_state: str
    address_zip: str
    withholding_exemptions: int


@dataclass
class QBTimeEntry:
    """Time entry data from QB (Time by Job Detail or timesheet)."""
    employee_qb_id: str
    employee_name: str
    date: date
    hours_worked: Decimal  # Total hours (will be broken down by time type in payroll)
    job_qb_id: str  # Customer/Job ID
    job_name: str
    payroll_class: str  # May map to workClass


@dataclass
class QBPayrollEntry:
    """Payroll entry (from paycheck or payroll detail)."""
    employee_qb_id: str
    employee_name: str
    ssn: str
    job_qb_id: str
    job_name: str
    check_number: str
    check_date: date
    
    # Hours by type (for the week)
    hours_straight: Decimal
    hours_overtime: Decimal
    hours_doubletime: Decimal
    
    # Rates
    rate_straight: Decimal
    rate_overtime: Decimal
    rate_doubletime: Decimal
    
    # Amounts
    gross_amount: Decimal
    federal_tax: Decimal
    fica: Decimal
    state_tax: Decimal
    sdi: Decimal
    sui: Decimal
    other_deductions: Decimal
    fringe_contributions: Decimal
    net_amount: Decimal
    
    # For multi-job weeks
    gross_all_work: Decimal  # Total gross across all jobs
    

@dataclass
class QBJob:
    """Customer/Job reference from QB."""
    qb_id: str
    customer_name: str
    job_name: str
    full_name: str  # "Customer:Job"
    dir_project_id: Optional[str] = None  # Can be stored in custom field


class QBDataExtractor(ABC):
    """Abstract base class for QB data extraction."""
    
    @abstractmethod
    def get_employees(self) -> List[QBEmployee]:
        """Fetch all employees from QB."""
        pass
    
    @abstractmethod
    def get_time_entries(self, week_ending: date) -> List[QBTimeEntry]:
        """Fetch time entries for a specific week."""
        pass
    
    @abstractmethod
    def get_payroll_entries(self, week_ending: date) -> List[QBPayrollEntry]:
        """Fetch payroll entries (paychecks) for a specific week."""
        pass
    
    @abstractmethod
    def get_jobs(self) -> List[QBJob]:
        """Fetch all customer/job listings."""
        pass


class QBDesktopExtractor(QBDataExtractor):
    """
    QuickBooks Desktop data extraction via Web Connector or SDK.
    Placeholder for actual qbXML/QBWC implementation.
    
    Note: This requires the QB Web Connector to be running and configured.
    Actual implementation depends on qbXML library and QBWC setup.
    """
    
    def __init__(self, qbwc_url: str = "http://localhost:8000"):
        """
        Initialize QB Desktop extractor.
        
        Args:
            qbwc_url: URL to QB Web Connector service
        """
        self.qbwc_url = qbwc_url
        # In real implementation, would establish QBWC connection here
    
    def get_employees(self) -> List[QBEmployee]:
        """
        Query EmployeeList in QB Desktop and extract employee data.
        Uses qbXML query: <EmployeeQuery>
        """
        # TODO: Implement qbXML query for employee list
        # Would parse QB XML response and return List[QBEmployee]
        return []
    
    def get_time_entries(self, week_ending: date) -> List[QBTimeEntry]:
        """
        Query TimeTrackingQuery or fetch from Time by Job Detail report.
        """
        # TODO: Implement time entry extraction
        return []
    
    def get_payroll_entries(self, week_ending: date) -> List[QBPayrollEntry]:
        """
        Query CheckQuery with date filter and payroll item details.
        """
        # TODO: Implement payroll check extraction with line items
        return []
    
    def get_jobs(self) -> List[QBJob]:
        """
        Query CustomerQuery (filtering for Jobs only).
        """
        # TODO: Implement job/project list extraction
        return []


class QBOnlineExtractor(QBDataExtractor):
    """
    QuickBooks Online data extraction via OAuth2 REST API.
    Uses official Intuit QBO REST endpoints.
    """
    
    def __init__(self, realm_id: str, access_token: str, base_url: str = "https://quickbooks.api.intuit.com"):
        """
        Initialize QB Online extractor.
        
        Args:
            realm_id: QB company ID (from OAuth)
            access_token: Valid OAuth2 access token
            base_url: API base URL (default production)
        """
        self.realm_id = realm_id
        self.access_token = access_token
        self.base_url = base_url
        # TODO: Initialize httpx or requests client with bearer token auth
    
    def get_employees(self) -> List[QBEmployee]:
        """
        Query QBO /Employee endpoint.
        Note: QBO doesn't have deep employee data like Desktop;
        may need to use custom fields for SSN if required.
        """
        # TODO: GET /v2/{realm_id}/query?query=select * from Employee
        return []
    
    def get_time_entries(self, week_ending: date) -> List[QBTimeEntry]:
        """
        Query /TimeActivity endpoint with date range.
        """
        # TODO: GET /v2/{realm_id}/query?query=select * from TimeActivity 
        #       where TxnDate >= '{start}' and TxnDate <= '{end}'
        return []
    
    def get_payroll_entries(self, week_ending: date) -> List[QBPayrollEntry]:
        """
        QBO doesn't have traditional payroll checks; would need custom handling.
        Could query CheckPayment or use custom journal entries.
        """
        # Placeholder - QBO payroll integration is more complex
        return []
    
    def get_jobs(self) -> List[QBJob]:
        """
        Query QBO /Customer endpoint (filtered for those with active jobs/classes).
        """
        # TODO: GET /v2/{realm_id}/query?query=select * from Customer
        return []


class SampleQBDataProvider(QBDataExtractor):
    """
    Provides sample QB data for testing and prototype demonstration.
    Does not connect to actual QB; returns hardcoded sample data.
    """
    
    def __init__(self):
        """Initialize with sample data."""
        self._sample_employees = self._create_sample_employees()
        self._sample_jobs = self._create_sample_jobs()
    
    @staticmethod
    def _create_sample_employees() -> List[QBEmployee]:
        """Create sample employees for demo."""
        return [
            QBEmployee(
                qb_id="EMP001",
                full_name="John Smith",
                ssn="123456789",
                address_street="100 Main St",
                address_city="Oakland",
                address_state="CA",
                address_zip="94612",
                withholding_exemptions=1,
            ),
            QBEmployee(
                qb_id="EMP002",
                full_name="Maria Garcia",
                ssn="234567890",
                address_street="200 Oak Ave",
                address_city="San Francisco",
                address_state="CA",
                address_zip="94102",
                withholding_exemptions=2,
            ),
            QBEmployee(
                qb_id="EMP003",
                full_name="Robert Johnson",
                ssn="345678901",
                address_street="300 Pine Blvd",
                address_city="Los Angeles",
                address_state="CA",
                address_zip="90001",
                withholding_exemptions=0,
            ),
        ]
    
    @staticmethod
    def _create_sample_jobs() -> List[QBJob]:
        """Create sample jobs/projects for demo."""
        return [
            QBJob(
                qb_id="JOB001",
                customer_name="City of Oakland",
                job_name="Water Treatment Plant Upgrade",
                full_name="City of Oakland:Water Treatment Plant",
                dir_project_id="98765",
            ),
            QBJob(
                qb_id="JOB002",
                customer_name="County Roads Dept",
                job_name="Highway 101 Repair",
                full_name="County Roads Dept:Highway 101",
                dir_project_id="87654",
            ),
        ]
    
    def get_employees(self) -> List[QBEmployee]:
        """Return sample employees."""
        return self._sample_employees
    
    def get_time_entries(self, week_ending: date) -> List[QBTimeEntry]:
        """Return sample time entries for the week."""
        entries = []
        start_date = week_ending - timedelta(days=6)
        
        # Sample: John worked 5 days on JOB001, Maria worked 4 days
        for i, day_offset in enumerate(range(7)):
            entry_date = start_date + timedelta(days=day_offset)
            
            if day_offset < 5:  # Mon-Fri
                entries.append(QBTimeEntry(
                    employee_qb_id="EMP001",
                    employee_name="John Smith",
                    date=entry_date,
                    hours_worked=Decimal("8.00"),
                    job_qb_id="JOB001",
                    job_name="Water Treatment Plant",
                    payroll_class="Regular",
                ))
            
            if day_offset < 4:  # Mon-Thu
                entries.append(QBTimeEntry(
                    employee_qb_id="EMP002",
                    employee_name="Maria Garcia",
                    date=entry_date,
                    hours_worked=Decimal("8.00"),
                    job_qb_id="JOB001",
                    job_name="Water Treatment Plant",
                    payroll_class="Regular",
                ))
            
            if day_offset >= 4 and day_offset < 6:  # Fri-Sat
                entries.append(QBTimeEntry(
                    employee_qb_id="EMP003",
                    employee_name="Robert Johnson",
                    date=entry_date,
                    hours_worked=Decimal("8.00"),
                    job_qb_id="JOB001",
                    job_name="Water Treatment Plant",
                    payroll_class="Regular",
                ))
        
        return entries
    
    def get_payroll_entries(self, week_ending: date) -> List[QBPayrollEntry]:
        """Return sample payroll entries."""
        return [
            QBPayrollEntry(
                employee_qb_id="EMP001",
                employee_name="John Smith",
                ssn="123456789",
                job_qb_id="JOB001",
                job_name="Water Treatment Plant",
                check_number="1001",
                check_date=week_ending,
                hours_straight=Decimal("40.00"),
                hours_overtime=Decimal("0.00"),
                hours_doubletime=Decimal("0.00"),
                rate_straight=Decimal("45.50"),
                rate_overtime=Decimal("68.25"),
                rate_doubletime=Decimal("91.00"),
                gross_amount=Decimal("1820.00"),
                federal_tax=Decimal("182.00"),
                fica=Decimal("139.00"),
                state_tax=Decimal("91.00"),
                sdi=Decimal("27.30"),
                sui=Decimal("0.00"),
                other_deductions=Decimal("50.00"),
                fringe_contributions=Decimal("200.00"),
                net_amount=Decimal("1130.70"),
                gross_all_work=Decimal("1820.00"),
            ),
            QBPayrollEntry(
                employee_qb_id="EMP002",
                employee_name="Maria Garcia",
                ssn="234567890",
                job_qb_id="JOB001",
                job_name="Water Treatment Plant",
                check_number="1002",
                check_date=week_ending,
                hours_straight=Decimal("32.00"),
                hours_overtime=Decimal("8.00"),
                hours_doubletime=Decimal("0.00"),
                rate_straight=Decimal("42.00"),
                rate_overtime=Decimal("63.00"),
                rate_doubletime=Decimal("84.00"),
                gross_amount=Decimal("1848.00"),
                federal_tax=Decimal("184.80"),
                fica=Decimal("141.27"),
                state_tax=Decimal("92.40"),
                sdi=Decimal("27.72"),
                sui=Decimal("0.00"),
                other_deductions=Decimal("40.00"),
                fringe_contributions=Decimal("186.00"),
                net_amount=Decimal("1177.81"),
                gross_all_work=Decimal("1848.00"),
            ),
            QBPayrollEntry(
                employee_qb_id="EMP003",
                employee_name="Robert Johnson",
                ssn="345678901",
                job_qb_id="JOB001",
                job_name="Water Treatment Plant",
                check_number="1003",
                check_date=week_ending,
                hours_straight=Decimal("16.00"),
                hours_overtime=Decimal("0.00"),
                hours_doubletime=Decimal("0.00"),
                rate_straight=Decimal("38.75"),
                rate_overtime=Decimal("58.13"),
                rate_doubletime=Decimal("77.50"),
                gross_amount=Decimal("620.00"),
                federal_tax=Decimal("62.00"),
                fica=Decimal("47.43"),
                state_tax=Decimal("31.00"),
                sdi=Decimal("9.30"),
                sui=Decimal("0.00"),
                other_deductions=Decimal("20.00"),
                fringe_contributions=Decimal("124.00"),
                net_amount=Decimal("326.27"),
                gross_all_work=Decimal("620.00"),
            ),
        ]
    
    def get_jobs(self) -> List[QBJob]:
        """Return sample jobs."""
        return self._sample_jobs
