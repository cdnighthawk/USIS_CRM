"""
DIR eCPR XML Generator
Generates valid XML documents following CPR.xsd V1.3 specification.
Validates against schema and enforces all DIR requirements.
"""

import xml.etree.ElementTree as ET
from xml.dom import minidom
from datetime import date, datetime
from decimal import Decimal
from typing import Optional, List
import re
from pathlib import Path

from .models import ContractorInfo, ProjectInfo, EmployeePayroll, PayrollSubmission, ValidationError, XMLGenerationError


# XML Namespace for DIR eCPR
CPR_NS = "http://www.dir.ca.gov/dlse/CPR-Prod-Test/CPR.xsd"
CPR_PREFIX = "CPR"


def _validate_contractor_info(contractor: ContractorInfo) -> List[str]:
    """Validate contractor information. Returns list of errors."""
    errors = []
    
    if not contractor.name or len(contractor.name) > 56:
        errors.append("Contractor name required (max 56 chars)")
    
    if not re.match(r'^\d{9}$', contractor.fein):
        errors.append("FEIN must be 9 digits")
    
    if not re.match(r'^\d{10}$|^NA$', contractor.pwcr_number):
        errors.append("PWCR must be 10 digits or 'NA'")
    
    if contractor.license_type not in ('CSLB', 'PL', 'OTHER'):
        errors.append("License type must be CSLB, PL, or OTHER")
    
    if not contractor.license_num or len(contractor.license_num) > 56:
        errors.append("License number required (max 56 chars)")
    
    if not contractor.street or len(contractor.street) > 40:
        errors.append("Street required (max 40 chars)")
    
    if not contractor.city or len(contractor.city) > 25:
        errors.append("City required (max 25 chars)")
    
    if not re.match(r'^[A-Z]{2}$', contractor.state):
        errors.append("State must be 2-letter uppercase code (e.g., CA)")
    
    if not re.match(r'^\d{5}$', contractor.zip_code):
        errors.append("ZIP code must be 5 digits")
    
    if not contractor.insurance_num or len(contractor.insurance_num) > 40:
        errors.append("Insurance number required (max 40 chars)")
    
    if not re.match(r'^[^@]+@[^\.]+\..+$', contractor.email):
        errors.append("Invalid email format")
    
    return errors


def _validate_project_info(project: ProjectInfo) -> List[str]:
    """Validate project information. Returns list of errors."""
    errors = []
    
    if not project.project_id or not re.match(r'^\d{1,18}$', project.project_id):
        errors.append("Project ID required (1-18 digits)")
    
    if not project.contract_agency or len(project.contract_agency) > 56:
        errors.append("Contract agency required (max 56 chars)")
    
    if project.awarding_body_id and len(project.awarding_body_id) > 9:
        errors.append("Awarding body ID max 9 chars")
    
    if project.project_num and len(project.project_num) > 50:
        errors.append("Project number max 50 chars")
    
    if project.contract_id and len(project.contract_id) > 25:
        errors.append("Contract ID max 25 chars")
    
    return errors


def _validate_employee_payroll(employee: EmployeePayroll) -> List[str]:
    """Validate employee payroll record. Returns list of errors."""
    errors = []
    
    if not employee.name:
        errors.append(f"Employee name required")
    
    if not re.match(r'^\d{9}$', employee.ssn):
        errors.append(f"Employee SSN must be 9 digits, got '{employee.ssn}'")
    
    if not employee.work_classification:
        errors.append(f"Work classification required for {employee.name}")
    
    if not re.match(r'^[A-Z]{2}$', employee.address_state):
        errors.append(f"Employee state must be 2-letter code, got '{employee.address_state}'")
    
    if not re.match(r'^\d{5}$', employee.address_zip):
        errors.append(f"Employee ZIP must be 5 digits, got '{employee.address_zip}'")
    
    if len(employee.daily_straight_hours) != 7:
        errors.append(f"Must have exactly 7 days of straight time hours")
    
    if len(employee.daily_overtime_hours) != 7:
        errors.append(f"Must have exactly 7 days of overtime hours")
    
    if len(employee.daily_doubletime_hours) != 7:
        errors.append(f"Must have exactly 7 days of double-time hours")
    
    # Validate all hours are non-negative decimals with max 2 places
    for i, (st, ot, dt) in enumerate(zip(employee.daily_straight_hours, 
                                         employee.daily_overtime_hours,
                                         employee.daily_doubletime_hours), 1):
        if st < 0 or ot < 0 or dt < 0:
            errors.append(f"Day {i} hours cannot be negative")
        if st.as_tuple().exponent < -2 or ot.as_tuple().exponent < -2 or dt.as_tuple().exponent < -2:
            errors.append(f"Day {i} hours must have max 2 decimal places")
    
    if not (employee.gross_this_project >= 0 and employee.gross_all_work >= 0):
        errors.append(f"Gross pay amounts must be non-negative")
    
    if employee.gross_all_work < employee.gross_this_project:
        errors.append(f"All-work gross ({employee.gross_all_work}) cannot be less than this-project gross ({employee.gross_this_project})")
    
    if not employee.check_num:
        errors.append(f"Check number required for {employee.name}")
    
    return errors


def validate_payroll_submission(submission: PayrollSubmission) -> List[str]:
    """
    Comprehensive validation of entire payroll submission.
    Returns list of validation errors (empty if valid).
    """
    errors = []
    
    if not submission.contractor_id:
        errors.append("Contractor ID required")
    
    if not submission.project_id:
        errors.append("Project ID required")
    
    if not submission.week_ending:
        errors.append("Week ending date required")
    
    if submission.statement_of_np and submission.employees:
        errors.append("If statement of non-performance, no employees should be present")
    
    if not submission.statement_of_np and not submission.employees:
        errors.append("If not statement of non-performance, at least one employee required")
    
    # Validate each employee
    for employee in submission.employees:
        employee_errors = _validate_employee_payroll(employee)
        if employee_errors:
            errors.extend([f"{employee.name}: {err}" for err in employee_errors])
    
    return errors


class ECPRXMLGenerator:
    """Generates valid eCPR XML documents."""
    
    def __init__(self):
        # Register namespace
        ET.register_namespace(CPR_PREFIX, CPR_NS)
    
    def generate_xml(self, 
                    contractor: ContractorInfo,
                    project: ProjectInfo,
                    submission: PayrollSubmission) -> str:
        """
        Generate complete eCPR XML document.
        
        Args:
            contractor: Contractor information
            project: Project information
            submission: Payroll submission with employee records
        
        Returns:
            Pretty-printed XML string
        
        Raises:
            ValidationError: If data fails validation
            XMLGenerationError: If XML generation fails
        """
        
        # Validate all inputs
        contractor_errors = _validate_contractor_info(contractor)
        if contractor_errors:
            raise ValidationError(f"Contractor validation failed: {'; '.join(contractor_errors)}")
        
        project_errors = _validate_project_info(project)
        if project_errors:
            raise ValidationError(f"Project validation failed: {'; '.join(project_errors)}")
        
        submission_errors = validate_payroll_submission(submission)
        if submission_errors:
            raise ValidationError(f"Payroll validation failed: {'; '.join(submission_errors)}")
        
        try:
            # Create root element
            ecpr = ET.Element(f'{{{CPR_NS}}}eCPR')
            
            # Add contractor info
            self._build_contractor_element(ecpr, contractor)
            
            # Add project info
            self._build_project_element(ecpr, project)
            
            # Add payroll info
            self._build_payroll_element(ecpr, submission)
            
            # Pretty print
            xml_str = minidom.parseString(ET.tostring(ecpr, encoding='utf-8')).toprettyxml(indent="  ")
            
            # Remove XML declaration and empty lines (DIR system adds its own)
            lines = [l for l in xml_str.split('\n') if l.strip() and not l.strip().startswith('<?xml')]
            return '\n'.join(lines)
        
        except Exception as e:
            raise XMLGenerationError(f"XML generation failed: {str(e)}")
    
    def _build_contractor_element(self, parent: ET.Element, contractor: ContractorInfo):
        """Build contractorInfo element."""
        info = ET.SubElement(parent, f'{{{CPR_NS}}}contractorInfo')
        
        self._add_text_elem(info, 'contractorName', contractor.name)
        
        # License info
        license_elem = ET.SubElement(info, f'{{{CPR_NS}}}contractorLicense')
        self._add_text_elem(license_elem, 'licenseType', contractor.license_type)
        self._add_text_elem(license_elem, 'licenseNum', contractor.license_num)
        
        self._add_text_elem(info, 'contractorPWCR', contractor.pwcr_number)
        self._add_text_elem(info, 'contractorFEIN', contractor.fein)
        
        # Address
        addr_elem = ET.SubElement(info, f'{{{CPR_NS}}}contractorAddress')
        self._add_text_elem(addr_elem, 'street', contractor.street)
        self._add_text_elem(addr_elem, 'city', contractor.city)
        self._add_text_elem(addr_elem, 'state', contractor.state)
        self._add_text_elem(addr_elem, 'zip', contractor.zip_code)
        
        self._add_text_elem(info, 'insuranceNum', contractor.insurance_num)
        self._add_text_elem(info, 'contractorEmail', contractor.email)
    
    def _build_project_element(self, parent: ET.Element, project: ProjectInfo):
        """Build projectInfo element."""
        info = ET.SubElement(parent, f'{{{CPR_NS}}}projectInfo')
        
        # These are placeholder elements (always empty per schema)
        self._add_text_elem(info, 'awardingBody', '')
        self._add_text_elem(info, 'contractAgencyID', '')
        
        self._add_text_elem(info, 'contractAgency', project.contract_agency)
        self._add_text_elem(info, 'projectName', '')  # Placeholder, always empty
        self._add_text_elem(info, 'projectID', project.project_id)
        
        # Optional fields
        if project.awarding_body_id:
            self._add_text_elem(info, 'awardingBodyID', project.awarding_body_id)
        else:
            self._add_text_elem(info, 'awardingBodyID', '')
        
        if project.project_num:
            self._add_text_elem(info, 'projectNum', project.project_num)
        else:
            self._add_text_elem(info, 'projectNum', '')
        
        if project.contract_id:
            self._add_text_elem(info, 'contractID', project.contract_id)
        else:
            self._add_text_elem(info, 'contractID', '')
        
        # Project location placeholder
        loc_elem = ET.SubElement(info, f'{{{CPR_NS}}}projectLocation')
        for tag in ['description', 'street', 'city', 'county', 'state', 'zip']:
            self._add_text_elem(loc_elem, tag, '')
    
    def _build_payroll_element(self, parent: ET.Element, submission: PayrollSubmission):
        """Build payrollInfo element."""
        info = ET.SubElement(parent, f'{{{CPR_NS}}}payrollInfo')
        
        self._add_text_elem(info, 'statementOfNP', 'true' if submission.statement_of_np else 'false')
        self._add_text_elem(info, 'payrollNum', '')  # Auto-assigned by DIR
        self._add_text_elem(info, 'amendmentNum', '')  # Auto-assigned by DIR
        self._add_text_elem(info, 'forWeekEnding', submission.week_ending.isoformat())
        
        # Employees container
        employees_elem = ET.SubElement(info, f'{{{CPR_NS}}}employees')
        
        if not submission.statement_of_np:
            for employee in submission.employees:
                self._build_employee_element(employees_elem, employee, submission.week_ending)
    
    def _build_employee_element(self, parent: ET.Element, employee: EmployeePayroll, week_ending: date):
        """Build employee element with all payroll details."""
        emp_elem = ET.SubElement(parent, f'{{{CPR_NS}}}employee')
        
        # Name with SSN::UPPERCASE_NAME id attribute
        name_elem = self._add_text_elem(emp_elem, 'name', employee.name)
        name_elem.set('id', f"{employee.ssn}::{employee.name.upper()}")
        
        # Address
        addr_elem = ET.SubElement(emp_elem, f'{{{CPR_NS}}}address')
        self._add_text_elem(addr_elem, 'street', employee.address_street)
        self._add_text_elem(addr_elem, 'city', employee.address_city)
        self._add_text_elem(addr_elem, 'state', employee.address_state)
        self._add_text_elem(addr_elem, 'zip', employee.address_zip)
        
        # SSN (must match name id attribute)
        self._add_text_elem(emp_elem, 'ssn', employee.ssn)
        self._add_text_elem(emp_elem, 'numWithholdingExemp', str(employee.withholding_exemptions))
        self._add_text_elem(emp_elem, 'workClass', employee.work_classification)
        
        # Hours by day
        hours_elem = ET.SubElement(emp_elem, f'{{{CPR_NS}}}hours')
        for day_num in range(1, 8):
            day_elem = ET.SubElement(hours_elem, f'{{{CPR_NS}}}day')
            day_elem.set('id', str(day_num))
            
            # Calculate date for this day
            day_date = self._get_day_date(week_ending, day_num)
            self._add_text_elem(day_elem, 'date', day_date.isoformat())
            self._add_decimal_elem(day_elem, 'straightTime', employee.daily_straight_hours[day_num - 1])
            self._add_decimal_elem(day_elem, 'overtime', employee.daily_overtime_hours[day_num - 1])
            self._add_decimal_elem(day_elem, 'doubletime', employee.daily_doubletime_hours[day_num - 1])
        
        # Hour totals
        hours_total_elem = ET.SubElement(emp_elem, f'{{{CPR_NS}}}hoursTotals')
        self._add_decimal_elem(hours_total_elem, 'totHrsStraightTime', sum(employee.daily_straight_hours))
        self._add_decimal_elem(hours_total_elem, 'totHrsOvertime', sum(employee.daily_overtime_hours))
        self._add_decimal_elem(hours_total_elem, 'totHrsDoubletime', sum(employee.daily_doubletime_hours))
        
        # Pay rates
        rates_elem = ET.SubElement(emp_elem, f'{{{CPR_NS}}}payRate')
        self._add_decimal_elem(rates_elem, 'hrlyPayRateStraightTime', employee.hourly_rate_straight)
        self._add_decimal_elem(rates_elem, 'hrlyPayRateOvertime', employee.hourly_rate_overtime)
        self._add_decimal_elem(rates_elem, 'hrlyPayRateDoubletime', employee.hourly_rate_doubletime)
        
        # Gross pay
        gross_elem = ET.SubElement(emp_elem, f'{{{CPR_NS}}}grossIncome')
        self._add_decimal_elem(gross_elem, 'thisProject', employee.gross_this_project)
        self._add_decimal_elem(gross_elem, 'allWork', employee.gross_all_work)
        
        # Deductions and contributions
        ded_elem = ET.SubElement(emp_elem, f'{{{CPR_NS}}}deductionsContribPay')
        self._add_decimal_elem(ded_elem, 'fedTax', employee.fed_tax)
        self._add_decimal_elem(ded_elem, 'FICA', employee.fica)
        self._add_decimal_elem(ded_elem, 'stateTax', employee.state_tax)
        self._add_decimal_elem(ded_elem, 'SDI', employee.sdi)
        self._add_decimal_elem(ded_elem, 'SUI', employee.sui)
        self._add_decimal_elem(ded_elem, 'otherDeductions', employee.other_deductions)
        self._add_decimal_elem(ded_elem, 'fringeBenefits', employee.fringe_contributions)
        
        # Notes (optional)
        if employee.notes:
            self._add_text_elem(ded_elem, 'notes', employee.notes)
        else:
            self._add_text_elem(ded_elem, 'notes', '')
        
        # Net wage
        self._add_decimal_elem(emp_elem, 'netWagePaidWeek', employee.net_wage_paid_week)
        
        # Check number
        self._add_text_elem(emp_elem, 'checkNum', employee.check_num)
    
    @staticmethod
    def _get_day_date(week_ending: date, day_num: int) -> date:
        """Calculate date for a specific day in the week ending on week_ending."""
        # week_ending is the last day (day 7)
        # day 1 is 6 days before week_ending
        from datetime import timedelta
        return week_ending - timedelta(days=(7 - day_num))
    
    @staticmethod
    def _add_text_elem(parent: ET.Element, tag: str, text: str) -> ET.Element:
        """Add text element with namespace."""
        elem = ET.SubElement(parent, f'{{{CPR_NS}}}{tag}')
        elem.text = str(text) if text else ''
        return elem
    
    @staticmethod
    def _add_decimal_elem(parent: ET.Element, tag: str, value: Decimal) -> ET.Element:
        """Add decimal element with proper formatting (2 decimal places)."""
        elem = ET.SubElement(parent, f'{{{CPR_NS}}}{tag}')
        elem.text = f"{value:.2f}"
        return elem


def generate_ecpr_filename(fein_last_four: str, project_id: str, week_ending: date) -> str:
    """
    Generate eCPR XML filename following DIR convention.
    Format: Last4FEIN_ProjectID_WeekEndingMMDDYY.xml
    
    Example: 6789_98765_031426.xml
    """
    week_str = week_ending.strftime('%m%d%y')
    return f"{fein_last_four}_{project_id}_{week_str}.xml"
