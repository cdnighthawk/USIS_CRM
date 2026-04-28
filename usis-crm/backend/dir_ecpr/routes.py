"""
DIR eCPR Flask Routes
API endpoints for certified payroll operations.
"""

from flask import Blueprint, request, jsonify, send_from_directory
from datetime import date, datetime, timedelta
from decimal import Decimal
import json
import traceback
from pathlib import Path
from typing import Optional, List

from .models import (
    ContractorInfo, ProjectInfo, EmployeePayroll, PayrollSubmission,
    ValidationError, XMLGenerationError
)
from .xml_generator import ECPRXMLGenerator, validate_payroll_submission, generate_ecpr_filename
from .qb_extractor import SampleQBDataProvider, QBEmployee, QBPayrollEntry
from .schema import init_dir_schema

# Create blueprint
dir_ecpr_bp = Blueprint('dir_ecpr', __name__, url_prefix='/api/dir-ecpr')

# Initialize XML generator
xml_generator = ECPRXMLGenerator()

# Sample QB provider for demo
qb_provider = SampleQBDataProvider()


def ensure_dir_schema(db_conn):
    """Initialize DIR eCPR database schema."""
    try:
        init_dir_schema(db_conn)
    except Exception as e:
        print(f"⚠ DIR schema initialization warning: {e}")


@dir_ecpr_bp.route('/test', methods=['GET'])
def test_endpoint():
    """Test endpoint to verify module is loaded."""
    return jsonify({
        'status': 'ok',
        'message': 'DIR eCPR module loaded',
        'version': '1.0',
        'endpoints': {
            'projects': 'GET /api/dir-ecpr/projects',
            'contractors': 'GET /api/dir-ecpr/contractors',
            'sample-data': 'GET /api/dir-ecpr/sample-data/{week_ending}',
            'generate-xml': 'POST /api/dir-ecpr/generate-xml',
            'submissions': 'GET /api/dir-ecpr/submissions',
        }
    })


@dir_ecpr_bp.route('/sample-data/<week_ending_str>', methods=['GET'])
def get_sample_data(week_ending_str: str):
    """
    Get sample QB data for a specific week ending date.
    Used for prototype and testing without live QB connection.
    
    Example: GET /api/dir-ecpr/sample-data/2026-03-14
    """
    try:
        week_ending = date.fromisoformat(week_ending_str)
    except ValueError:
        return jsonify({
            'error': 'Invalid date format. Use YYYY-MM-DD.',
            'example': '2026-03-14'
        }), 400
    
    try:
        # Get sample data
        employees = qb_provider.get_employees()
        payroll_entries = qb_provider.get_payroll_entries(week_ending)
        jobs = qb_provider.get_jobs()
        
        return jsonify({
            'week_ending': week_ending.isoformat(),
            'employees': [
                {
                    'qb_id': e.qb_id,
                    'name': e.full_name,
                    'ssn': e.ssn,
                    'address': f"{e.address_street}, {e.address_city}, {e.address_state} {e.address_zip}",
                    'withholding_exemptions': e.withholding_exemptions,
                }
                for e in employees
            ],
            'payroll_entries': [
                {
                    'employee': pe.employee_name,
                    'ssn': pe.ssn,
                    'job': pe.job_name,
                    'check_number': pe.check_number,
                    'hours': {
                        'straight': str(pe.hours_straight),
                        'overtime': str(pe.hours_overtime),
                        'doubletime': str(pe.hours_doubletime),
                    },
                    'rates': {
                        'straight': str(pe.rate_straight),
                        'overtime': str(pe.rate_overtime),
                        'doubletime': str(pe.rate_doubletime),
                    },
                    'pay': {
                        'gross_this_project': str(pe.gross_amount),
                        'gross_all_work': str(pe.gross_all_work),
                        'deductions': {
                            'federal_tax': str(pe.federal_tax),
                            'fica': str(pe.fica),
                            'state_tax': str(pe.state_tax),
                            'sdi': str(pe.sdi),
                            'sui': str(pe.sui),
                        },
                        'fringe_contributions': str(pe.fringe_contributions),
                        'net_wage': str(pe.net_amount),
                    },
                }
                for pe in payroll_entries
            ],
            'jobs': [
                {
                    'qb_id': j.qb_id,
                    'customer': j.customer_name,
                    'job_name': j.job_name,
                    'dir_project_id': j.dir_project_id,
                }
                for j in jobs
            ],
        })
    
    except Exception as e:
        return jsonify({
            'error': 'Failed to fetch sample data',
            'details': str(e)
        }), 500


@dir_ecpr_bp.route('/generate-xml', methods=['POST'])
def generate_xml():
    """
    Generate eCPR XML from payroll data.
    
    Request body:
    {
        "contractor": {
            "name": "Happy Contractor",
            "fein": "123456789",
            "pwcr_number": "NA",
            "license_type": "CSLB",
            "license_num": "1234567",
            "street": "999 Main St",
            "city": "Oakland",
            "state": "CA",
            "zip_code": "94612",
            "insurance_num": "WC123456",
            "email": "contractor@example.com"
        },
        "project": {
            "project_id": "98765",
            "contract_agency": "City of Oakland",
            "awarding_body_id": "1234",
            "project_num": "2024-001",
            "contract_id": "ABC-123"
        },
        "week_ending": "2026-03-14",
        "employees": [
            {
                "name": "John Smith",
                "ssn": "123456789",
                "address_street": "100 Main St",
                "address_city": "Oakland",
                "address_state": "CA",
                "address_zip": "94612",
                "work_classification": "Laborer",
                "withholding_exemptions": 1,
                "daily_hours": {
                    "straight": [8.0, 8.0, 8.0, 8.0, 8.0, 0.0, 0.0],
                    "overtime": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
                    "doubletime": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
                },
                "hourly_rates": {
                    "straight": 45.50,
                    "overtime": 68.25,
                    "doubletime": 91.00
                },
                "gross_pay": {
                    "this_project": 1820.00,
                    "all_work": 1820.00
                },
                "deductions": {
                    "fed_tax": 182.00,
                    "fica": 139.00,
                    "state_tax": 91.00,
                    "sdi": 27.30,
                    "sui": 0.00,
                    "other_deductions": 50.00,
                    "fringe_contributions": 200.00
                },
                "net_wage": 1130.70,
                "check_num": "1001",
                "notes": "Regular week"
            }
        ]
    }
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400
        
        # Parse contractor info
        contractor_data = data.get('contractor', {})
        contractor = ContractorInfo(
            name=contractor_data.get('name', ''),
            fein=contractor_data.get('fein', ''),
            pwcr_number=contractor_data.get('pwcr_number', 'NA'),
            license_type=contractor_data.get('license_type', ''),
            license_num=contractor_data.get('license_num', ''),
            street=contractor_data.get('street', ''),
            city=contractor_data.get('city', ''),
            state=contractor_data.get('state', ''),
            zip_code=contractor_data.get('zip_code', ''),
            insurance_num=contractor_data.get('insurance_num', ''),
            email=contractor_data.get('email', ''),
        )
        
        # Parse project info
        project_data = data.get('project', {})
        project = ProjectInfo(
            project_id=project_data.get('project_id', ''),
            contract_agency=project_data.get('contract_agency', ''),
            awarding_body_id=project_data.get('awarding_body_id'),
            project_num=project_data.get('project_num'),
            contract_id=project_data.get('contract_id'),
        )
        
        # Parse week ending
        week_ending_str = data.get('week_ending', '')
        try:
            week_ending = date.fromisoformat(week_ending_str)
        except ValueError:
            return jsonify({
                'error': 'Invalid week_ending date. Use YYYY-MM-DD format.',
                'example': '2026-03-14'
            }), 400
        
        # Parse employees
        employees = []
        employees_data = data.get('employees', [])
        if not employees_data and not data.get('statement_of_np', False):
            return jsonify({'error': 'At least one employee required (or set statement_of_np=true)'}), 400
        
        for emp_data in employees_data:
            daily_hours = emp_data.get('daily_hours', {})
            straight = [Decimal(str(h)) for h in daily_hours.get('straight', [0]*7)]
            overtime = [Decimal(str(h)) for h in daily_hours.get('overtime', [0]*7)]
            doubletime = [Decimal(str(h)) for h in daily_hours.get('doubletime', [0]*7)]
            
            hourly_rates = emp_data.get('hourly_rates', {})
            gross_pay = emp_data.get('gross_pay', {})
            deductions = emp_data.get('deductions', {})
            
            employee = EmployeePayroll(
                name=emp_data.get('name', ''),
                ssn=emp_data.get('ssn', ''),
                address_street=emp_data.get('address_street', ''),
                address_city=emp_data.get('address_city', ''),
                address_state=emp_data.get('address_state', ''),
                address_zip=emp_data.get('address_zip', ''),
                work_classification=emp_data.get('work_classification', ''),
                withholding_exemptions=emp_data.get('withholding_exemptions', 0),
                daily_straight_hours=straight,
                daily_overtime_hours=overtime,
                daily_doubletime_hours=doubletime,
                hourly_rate_straight=Decimal(str(hourly_rates.get('straight', 0))),
                hourly_rate_overtime=Decimal(str(hourly_rates.get('overtime', 0))),
                hourly_rate_doubletime=Decimal(str(hourly_rates.get('doubletime', 0))),
                gross_this_project=Decimal(str(gross_pay.get('this_project', 0))),
                gross_all_work=Decimal(str(gross_pay.get('all_work', 0))),
                fed_tax=Decimal(str(deductions.get('fed_tax', 0))),
                fica=Decimal(str(deductions.get('fica', 0))),
                state_tax=Decimal(str(deductions.get('state_tax', 0))),
                sdi=Decimal(str(deductions.get('sdi', 0))),
                sui=Decimal(str(deductions.get('sui', 0))),
                other_deductions=Decimal(str(deductions.get('other_deductions', 0))),
                fringe_contributions=Decimal(str(deductions.get('fringe_contributions', 0))),
                net_wage_paid_week=Decimal(str(emp_data.get('net_wage', 0))),
                check_num=emp_data.get('check_num', ''),
                notes=emp_data.get('notes'),
            )
            employees.append(employee)
        
        # Create submission
        submission = PayrollSubmission(
            project_id=1,  # Would come from DB in production
            contractor_id=1,  # Would come from DB in production
            week_ending=week_ending,
            statement_of_np=data.get('statement_of_np', False),
            employees=employees,
        )
        
        # Generate XML
        xml_content = xml_generator.generate_xml(contractor, project, submission)
        
        # Generate filename
        fein_last_four = contractor.fein[-4:]
        filename = generate_ecpr_filename(fein_last_four, project.project_id, week_ending)
        
        return jsonify({
            'status': 'success',
            'filename': filename,
            'xml': xml_content,
            'validation_errors': [],
            'message': 'XML generated successfully'
        }), 200
    
    except ValidationError as e:
        return jsonify({
            'error': 'Validation failed',
            'details': str(e),
            'type': 'ValidationError'
        }), 400
    
    except XMLGenerationError as e:
        return jsonify({
            'error': 'XML generation failed',
            'details': str(e),
            'type': 'XMLGenerationError'
        }), 500
    
    except Exception as e:
        return jsonify({
            'error': 'Unexpected error',
            'details': str(e),
            'traceback': traceback.format_exc()
        }), 500


@dir_ecpr_bp.route('/validate', methods=['POST'])
def validate_payroll():
    """
    Validate payroll data without generating XML.
    Returns detailed validation errors.
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400
        
        # Quick validation on structure
        validation_errors = []
        
        if 'contractor' not in data:
            validation_errors.append('contractor field required')
        if 'project' not in data:
            validation_errors.append('project field required')
        if 'week_ending' not in data:
            validation_errors.append('week_ending field required')
        if 'employees' not in data and not data.get('statement_of_np', False):
            validation_errors.append('employees field required (unless statement_of_np=true)')
        
        if validation_errors:
            return jsonify({
                'valid': False,
                'errors': validation_errors
            }), 400
        
        # Try to build objects and validate
        contractor_data = data.get('contractor', {})
        contractor = ContractorInfo(
            name=contractor_data.get('name', ''),
            fein=contractor_data.get('fein', ''),
            pwcr_number=contractor_data.get('pwcr_number', 'NA'),
            license_type=contractor_data.get('license_type', ''),
            license_num=contractor_data.get('license_num', ''),
            street=contractor_data.get('street', ''),
            city=contractor_data.get('city', ''),
            state=contractor_data.get('state', ''),
            zip_code=contractor_data.get('zip_code', ''),
            insurance_num=contractor_data.get('insurance_num', ''),
            email=contractor_data.get('email', ''),
        )
        
        project_data = data.get('project', {})
        project = ProjectInfo(
            project_id=project_data.get('project_id', ''),
            contract_agency=project_data.get('contract_agency', ''),
        )
        
        week_ending = date.fromisoformat(data.get('week_ending', '2026-01-01'))
        
        # Minimal submission for validation
        submission = PayrollSubmission(
            project_id=1,
            contractor_id=1,
            week_ending=week_ending,
            statement_of_np=data.get('statement_of_np', False),
            employees=[],
        )
        
        errors = validate_payroll_submission(submission)
        
        if errors:
            return jsonify({
                'valid': False,
                'errors': errors
            }), 400
        
        return jsonify({
            'valid': True,
            'errors': []
        }), 200
    
    except Exception as e:
        return jsonify({
            'error': 'Validation check failed',
            'details': str(e)
        }), 500


@dir_ecpr_bp.route('/submissions', methods=['GET'])
def get_submissions():
    """
    Get list of payroll submissions (with filters).
    
    Query parameters:
    - week_ending: Filter by week ending date (YYYY-MM-DD)
    - status: Filter by submission status (DRAFT, SUBMITTED, ACCEPTED, REJECTED)
    - limit: Max results (default 50)
    - offset: Pagination offset (default 0)
    """
    try:
        week_ending = request.args.get('week_ending')
        status = request.args.get('status', 'DRAFT')
        limit = int(request.args.get('limit', 50))
        offset = int(request.args.get('offset', 0))
        
        # TODO: Query database for submissions
        # For now, return empty list with structure
        
        return jsonify({
            'submissions': [],
            'total': 0,
            'limit': limit,
            'offset': offset,
            'filters': {
                'week_ending': week_ending,
                'status': status
            }
        }), 200
    
    except Exception as e:
        return jsonify({
            'error': 'Failed to fetch submissions',
            'details': str(e)
        }), 500


@dir_ecpr_bp.route('/submissions/<int:submission_id>', methods=['GET'])
def get_submission_detail(submission_id: int):
    """Get detailed submission information."""
    try:
        # TODO: Query database for submission details
        return jsonify({
            'error': 'Submission not found'
        }), 404
    except Exception as e:
        return jsonify({
            'error': 'Failed to fetch submission',
            'details': str(e)
        }), 500


@dir_ecpr_bp.route('/submissions/<int:submission_id>/download', methods=['GET'])
def download_xml(submission_id: int):
    """Download generated XML file for a submission."""
    try:
        # TODO: Query database, generate/retrieve XML, send file
        return jsonify({
            'error': 'XML not available'
        }), 404
    except Exception as e:
        return jsonify({
            'error': 'Failed to download XML',
            'details': str(e)
        }), 500


@dir_ecpr_bp.route('/example', methods=['GET'])
def get_example_payload():
    """Get example JSON payload for XML generation."""
    example = {
        "contractor": {
            "name": "Happy Contractor",
            "fein": "123456789",
            "pwcr_number": "NA",
            "license_type": "CSLB",
            "license_num": "1234567",
            "street": "999 Carrier Rd",
            "city": "Oakland",
            "state": "CA",
            "zip_code": "94612",
            "insurance_num": "WC123456",
            "email": "john@broadway.com"
        },
        "project": {
            "project_id": "98765",
            "contract_agency": "City of Oakland",
            "awarding_body_id": "1234",
            "project_num": "2024-001",
            "contract_id": "ABC-123"
        },
        "week_ending": "2026-03-14",
        "statement_of_np": False,
        "employees": [
            {
                "name": "John Smith",
                "ssn": "123456789",
                "address_street": "999 Main St",
                "address_city": "Oakland",
                "address_state": "CA",
                "address_zip": "94612",
                "work_classification": "Laborer",
                "withholding_exemptions": 1,
                "daily_hours": {
                    "straight": [8.0, 8.0, 8.0, 8.0, 8.0, 0.0, 0.0],
                    "overtime": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
                    "doubletime": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
                },
                "hourly_rates": {
                    "straight": 45.50,
                    "overtime": 68.25,
                    "doubletime": 91.00
                },
                "gross_pay": {
                    "this_project": 1820.00,
                    "all_work": 1820.00
                },
                "deductions": {
                    "fed_tax": 182.00,
                    "fica": 139.00,
                    "state_tax": 91.00,
                    "sdi": 27.30,
                    "sui": 0.00,
                    "other_deductions": 50.00,
                    "fringe_contributions": 200.00
                },
                "net_wage": 1130.70,
                "check_num": "1001",
                "notes": "Regular week"
            }
        ]
    }
    return jsonify(example), 200
