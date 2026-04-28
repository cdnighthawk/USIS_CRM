# DIR eCPR Automation Feature
## California Department of Industrial Relations Electronic Certified Payroll Reporting

This module automates the creation and management of DIR eCPR (Electronic Certified Payroll Reporting) submissions for California public works projects. It pulls payroll data from QuickBooks, validates it against DIR requirements, generates valid XML, and enables submission to the DIR eCPR portal.

---

## Features

✅ **XML Generation** – Generates valid eCPR XML following CPR.xsd V1.3 specification  
✅ **Data Validation** – Comprehensive pre-generation checks with user-friendly error messages  
✅ **QB Integration** – Modules for QuickBooks Desktop (QBWC/qbXML) and QB Online (REST API)  
✅ **Sample Data Provider** – Demo mode with realistic sample payroll data  
✅ **Database Schema** – Tables for contractors, projects, employees, payroll items, submissions  
✅ **REST API** – Endpoints for XML generation, validation, submission history, downloads  
✅ **Security** – SSN encryption support, role-based access, audit logging  

---

## Quick Start

### 1. Database Setup

The module automatically initializes its schema on first use. To manually initialize:

```python
import psycopg2
from dir_ecpr.schema import init_dir_schema

db_conn = psycopg2.connect("dbname=CRM user=postgres host=localhost")
init_dir_schema(db_conn)
```

Or via SQL directly:

```bash
psql -U postgres -d CRM -f dir_ecpr/schema.sql
```

### 2. Sample Data for Testing

Load sample QB data:

```python
from dir_ecpr.sample_loader import load_sample_payroll_data
import psycopg2

db_conn = psycopg2.connect("dbname=CRM user=postgres host=localhost")
submission_id = load_sample_payroll_data(db_conn)
print(f"Sample data loaded, submission ID: {submission_id}")
```

### 3. Test the API

#### Generate Sample Data

```bash
curl "http://localhost:5000/api/dir-ecpr/sample-data/2026-03-14"
```

Response includes employees, payroll entries, and jobs in QB format.

#### Generate XML

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/generate-xml \
  -H "Content-Type: application/json" \
  -d @payload.json
```

Get the example payload:

```bash
curl http://localhost:5000/api/dir-ecpr/example
```

#### Validate Payroll Data

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/validate \
  -H "Content-Type: application/json" \
  -d @payload.json
```

---

## API Endpoints

### `GET /api/dir-ecpr/test`
Health check. Returns module status and available endpoints.

### `GET /api/dir-ecpr/sample-data/<week_ending_str>`
Fetch sample QB data for testing.

**Parameters:**
- `week_ending_str` – Date in YYYY-MM-DD format (e.g., `2026-03-14`)

**Response:**
```json
{
  "week_ending": "2026-03-14",
  "employees": [...],
  "payroll_entries": [...],
  "jobs": [...]
}
```

### `POST /api/dir-ecpr/generate-xml`
Generate eCPR XML from payroll data.

**Request Body:**
```json
{
  "contractor": { ... },
  "project": { ... },
  "week_ending": "2026-03-14",
  "employees": [ ... ]
}
```

**Response:**
```json
{
  "status": "success",
  "filename": "6789_98765_031426.xml",
  "xml": "<CPR:eCPR>...</CPR:eCPR>",
  "validation_errors": [],
  "message": "XML generated successfully"
}
```

### `POST /api/dir-ecpr/validate`
Validate payroll data without generating XML.

**Response:**
```json
{
  "valid": true,
  "errors": []
}
```

### `GET /api/dir-ecpr/submissions`
List payroll submissions with optional filters.

**Query Parameters:**
- `week_ending` – Filter by date (YYYY-MM-DD)
- `status` – Filter by status (DRAFT, SUBMITTED, ACCEPTED, REJECTED)
- `limit` – Max results (default 50)
- `offset` – Pagination offset (default 0)

### `GET /api/dir-ecpr/submissions/<id>`
Get detailed submission information.

### `GET /api/dir-ecpr/submissions/<id>/download`
Download generated XML file.

### `GET /api/dir-ecpr/example`
Get example JSON payload for reference.

---

## Data Structure

### Request Payload Format

```json
{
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
  "statement_of_np": false,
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
      "notes": "Optional notes"
    }
  ]
}
```

### Generated XML Sample

```xml
<CPR:eCPR xmlns:CPR="http://www.dir.ca.gov/dlse/CPR-Prod-Test/CPR.xsd">
  <CPR:contractorInfo>
    <CPR:contractorName>Happy Contractor</CPR:contractorName>
    <CPR:contractorLicense>
      <CPR:licenseType>CSLB</CPR:licenseType>
      <CPR:licenseNum>1234567</CPR:licenseNum>
    </CPR:contractorLicense>
    <CPR:contractorPWCR>NA</CPR:contractorPWCR>
    <CPR:contractorFEIN>123456789</CPR:contractorFEIN>
    <CPR:contractorAddress>
      <CPR:street>999 Carrier Rd</CPR:street>
      <CPR:city>Oakland</CPR:city>
      <CPR:state>CA</CPR:state>
      <CPR:zip>94612</CPR:zip>
    </CPR:contractorAddress>
    <CPR:insuranceNum>WC123456</CPR:insuranceNum>
    <CPR:contractorEmail>john@broadway.com</CPR:contractorEmail>
  </CPR:contractorInfo>
  <CPR:projectInfo>
    <CPR:awardingBody/>
    <CPR:contractAgencyID/>
    <CPR:contractAgency>City of Oakland</CPR:contractAgency>
    <CPR:projectName/>
    <CPR:projectID>98765</CPR:projectID>
    ...
  </CPR:projectInfo>
  <CPR:payrollInfo>
    ...
  </CPR:payrollInfo>
</CPR:eCPR>
```

---

## Database Schema

### Tables

#### `dir_contractors`
Contractor/company information for eCPR submissions.

```sql
CREATE TABLE dir_contractors (
    contractor_id SERIAL PRIMARY KEY,
    company_name VARCHAR(56) NOT NULL,
    fein VARCHAR(9) NOT NULL UNIQUE,
    pwcr_number VARCHAR(10) DEFAULT 'NA',
    license_type VARCHAR(10) CHECK (license_type IN ('CSLB', 'PL', 'OTHER')),
    license_num VARCHAR(56) NOT NULL,
    street VARCHAR(40) NOT NULL,
    city VARCHAR(25) NOT NULL,
    state VARCHAR(2),
    zip_code VARCHAR(5),
    insurance_num VARCHAR(40),
    email VARCHAR(60) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

#### `dir_projects`
Public works projects for certified payroll.

```sql
CREATE TABLE dir_projects (
    project_id SERIAL PRIMARY KEY,
    dlse_project_id VARCHAR(18) NOT NULL UNIQUE,
    contract_agency VARCHAR(56) NOT NULL,
    awarding_body_id VARCHAR(9),
    project_num VARCHAR(50),
    contract_id VARCHAR(25),
    internal_project_name VARCHAR(256),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

#### `dir_employees`
Employee master data (synced from QB).

```sql
CREATE TABLE dir_employees (
    employee_id SERIAL PRIMARY KEY,
    contractor_id INTEGER NOT NULL REFERENCES dir_contractors(contractor_id),
    full_name VARCHAR(256) NOT NULL,
    ssn_encrypted TEXT NOT NULL,
    ssn_last_four VARCHAR(4),
    address_street VARCHAR(40) NOT NULL,
    address_city VARCHAR(25) NOT NULL,
    address_state VARCHAR(2),
    address_zip VARCHAR(5),
    default_work_classification VARCHAR(300),
    default_withholding_exemptions INTEGER DEFAULT 0,
    qb_employee_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(contractor_id, ssn_last_four)
);
```

#### `qb_payroll_item_mappings`
Maps QB payroll items/classifications to DIR work classifications.

```sql
CREATE TABLE qb_payroll_item_mappings (
    mapping_id SERIAL PRIMARY KEY,
    qb_item_code VARCHAR(50) NOT NULL,
    qb_item_name VARCHAR(256),
    dir_work_classification VARCHAR(300) NOT NULL,
    contractor_id INTEGER REFERENCES dir_contractors(contractor_id),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(qb_item_code, contractor_id)
);
```

#### `dir_payroll_submissions`
Payroll submission records.

```sql
CREATE TABLE dir_payroll_submissions (
    submission_id SERIAL PRIMARY KEY,
    contractor_id INTEGER NOT NULL REFERENCES dir_contractors(contractor_id),
    project_id INTEGER NOT NULL REFERENCES dir_projects(project_id),
    week_ending DATE NOT NULL,
    payroll_num INTEGER,
    amendment_num INTEGER DEFAULT 0,
    statement_of_np BOOLEAN DEFAULT FALSE,
    employee_count INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    submitted_at TIMESTAMP,
    dir_confirmation_num VARCHAR(100),
    submission_status VARCHAR(50) DEFAULT 'DRAFT',
    rejection_reason TEXT,
    notes TEXT,
    UNIQUE(contractor_id, project_id, week_ending, amendment_num)
);
```

#### `dir_payroll_records`
Individual employee payroll records (per submission).

```sql
CREATE TABLE dir_payroll_records (
    record_id SERIAL PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES dir_payroll_submissions(submission_id),
    employee_id INTEGER NOT NULL REFERENCES dir_employees(employee_id),
    work_classification VARCHAR(300) NOT NULL,
    withholding_exemptions INTEGER DEFAULT 0,
    -- Day-by-day hours (7 days)
    day1_straight DECIMAL(5,2), day1_overtime DECIMAL(5,2), day1_doubletime DECIMAL(5,2), day1_date DATE,
    day2_straight DECIMAL(5,2), day2_overtime DECIMAL(5,2), day2_doubletime DECIMAL(5,2), day2_date DATE,
    -- ... (days 3-7)
    -- Hour totals
    total_straight_hours DECIMAL(7,2),
    total_overtime_hours DECIMAL(7,2),
    total_doubletime_hours DECIMAL(7,2),
    -- Pay rates & amounts
    hourly_rate_straight DECIMAL(8,2),
    hourly_rate_overtime DECIMAL(8,2),
    hourly_rate_doubletime DECIMAL(8,2),
    gross_this_project DECIMAL(12,2),
    gross_all_work DECIMAL(12,2),
    -- Deductions
    fed_tax DECIMAL(12,2), fica DECIMAL(12,2), state_tax DECIMAL(12,2),
    sdi DECIMAL(12,2), sui DECIMAL(12,2), other_deductions DECIMAL(12,2),
    fringe_contributions DECIMAL(12,2),
    net_wage_paid_week DECIMAL(12,2),
    check_num VARCHAR(20),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

#### `dir_submission_audit_log`
Audit trail for all submission changes.

```sql
CREATE TABLE dir_submission_audit_log (
    log_id SERIAL PRIMARY KEY,
    submission_id INTEGER NOT NULL REFERENCES dir_payroll_submissions(submission_id),
    action VARCHAR(50),
    actor VARCHAR(256),
    changes_json TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## Validation Rules

### Pre-Generation Checks

1. **SSN Format** – Must be exactly 9 digits (validated against pattern `[0-9]{9}`)
2. **FEIN Format** – Must be exactly 9 digits
3. **Project ID** – Required, 1-18 digits, must match registered PWC-100 project
4. **License Type** – Must be CSLB, PL, or OTHER
5. **State Code** – Must be 2-letter uppercase (e.g., CA)
6. **ZIP Code** – Must be 5 digits
7. **Email** – Must match standard email pattern
8. **Hours Reconciliation** – Daily hours must not be negative, max 2 decimal places
9. **Gross Pay Logic** – All-work gross must be ≥ this-project gross
10. **Prevailing Wage** (optional) – Rates should meet or exceed DIR prevailing wage rates
11. **Classification Matching** – Work classifications must match DIR-approved list exactly (no spelling variations)

### Error Messages

All validation errors are user-friendly:

```json
{
  "valid": false,
  "errors": [
    "John Smith: Employee SSN must be 9 digits, got '12345678'",
    "Maria Garcia: Work classification 'Carpenter ' (with trailing space) not recognized",
    "Project ID required (1-18 digits)",
    "State must be 2-letter uppercase code (e.g., CA)"
  ]
}
```

---

## QuickBooks Integration

### QuickBooks Desktop

Use QuickBooks Web Connector (QBWC) or SDK for qbXML queries:

- **EmployeeList** – Extract employee names, SSNs, addresses, withholding exemptions
- **TimeTrackingQuery** – Extract daily hours by employee, job, and classification
- **CheckQuery** – Extract payroll checks with itemized deductions, rates, and amounts
- **CustomerQuery** – Extract jobs/projects and link to DIR Project IDs (via custom field)

*Implementation depends on QBWC setup and qbXML SDK.*

### QuickBooks Online

Use Official Intuit QBO REST API (OAuth2):

- `GET /v2/{realm}/query?query=select * from Employee`
- `GET /v2/{realm}/query?query=select * from TimeActivity`
- `GET /v2/{realm}/query?query=select * from Customer` (for jobs)

*Note: QBO doesn't have traditional payroll in all editions; custom field mapping may be required.*

### Sample Data Provider

For testing without QB connection:

```python
from dir_ecpr.qb_extractor import SampleQBDataProvider

provider = SampleQBDataProvider()
employees = provider.get_employees()
payroll_entries = provider.get_payroll_entries(week_ending)
jobs = provider.get_jobs()
```

---

## Configuration

### Environment Variables

```bash
# Optional: QB Web Connector URL
QBWC_URL=http://localhost:8000

# Optional: QB Online OAuth credentials (if using QBO)
QB_REALM_ID=...
QB_ACCESS_TOKEN=...
QB_BASE_URL=https://quickbooks.api.intuit.com
```

### QB Payroll Item Mappings

Store mappings in database to match QB items to DIR work classifications:

```sql
INSERT INTO qb_payroll_item_mappings 
(qb_item_code, qb_item_name, dir_work_classification, contractor_id)
VALUES
  ('LABOR', 'Laborer', 'Laborer', 1),
  ('CARP', 'Carpenter', 'Carpenter', 1),
  ('EQUIP', 'Equipment Operator', 'Equipment Operator', 1);
```

---

## Error Handling

### Common Errors & Solutions

| Error | Cause | Solution |
|-------|-------|----------|
| `ValidationError: Project ID required` | Missing `project_id` | Add project ID to request |
| `Employee SSN must be 9 digits` | SSN format invalid | Verify SSN is 9 digits, no dashes |
| `Work classification 'Laborer ' not recognized` | Trailing spaces in classification | Trim whitespace from QB data |
| `Gross all_work < gross_this_project` | Payroll logic error | Verify QB pay calculations |
| `XMLGenerationError: Unexpected error` | Unforeseen issue | Check logs, validate input data |

---

## Testing

### Unit Tests

```bash
cd usis-crm/backend
python -m pytest dir_ecpr/ -v
```

### Integration Test

```python
import requests
from datetime import date

# 1. Fetch sample data
resp = requests.get("http://localhost:5000/api/dir-ecpr/sample-data/2026-03-14")
sample_data = resp.json()

# 2. Get example payload
resp = requests.get("http://localhost:5000/api/dir-ecpr/example")
payload = resp.json()

# 3. Modify with sample data
payload['employees'] = sample_data['payroll_entries'][:1]  # Use first employee

# 4. Generate XML
resp = requests.post("http://localhost:5000/api/dir-ecpr/generate-xml", json=payload)
result = resp.json()

if resp.status_code == 200:
    print(f"✓ XML generated: {result['filename']}")
    print(f"✓ Length: {len(result['xml'])} characters")
    print(f"✓ Validation errors: {result['validation_errors']}")
else:
    print(f"✗ Error: {result['error']}")
    print(f"  {result['details']}")
```

---

## Deployment

### Prerequisites

- Python 3.9+
- Flask + Flask-CORS
- PostgreSQL 12+
- psycopg2-binary
- lxml (for XML validation, optional)

### Setup Steps

1. **Install dependencies:**
   ```bash
   pip install flask flask-cors psycopg2-binary
   ```

2. **Initialize database schema:**
   ```bash
   python -c "from dir_ecpr.schema import init_dir_schema; import psycopg2; db=psycopg2.connect('...'); init_dir_schema(db)"
   ```

3. **Load sample data (optional):**
   ```bash
   python -m dir_ecpr.sample_loader
   ```

4. **Start Flask backend:**
   ```bash
   python app.py
   ```

5. **Verify module is loaded:**
   ```bash
   curl http://localhost:5000/api/dir-ecpr/test
   ```

---

## Maintenance & Updates

### Adding New DIR Work Classifications

Add to QB payroll item mappings:

```sql
INSERT INTO qb_payroll_item_mappings 
(qb_item_code, qb_item_name, dir_work_classification)
VALUES ('IRONWORKER', 'Iron Worker', 'Iron Worker');
```

### Updating for Schema Changes

When DIR releases schema V1.4:

1. Download updated `CPR.xsd`
2. Review changes in `xml_generator.py`
3. Update validation rules if needed
4. Add regression tests

### DIR eCPR Portal Submission

Once eCPR XML is generated and validated:

1. Download XML file from `/api/dir-ecpr/submissions/<id>/download`
2. Log in to DIR eCPR portal: https://services.dir.ca.gov/eCPRClient/
3. Upload XML file
4. Verify DIR response and store confirmation number in database

---

## Support & Documentation

- **DIR eCPR Portal:** https://services.dir.ca.gov/eCPRClient/
- **Schema (V1.3):** https://www.dir.ca.gov/Public-Works/CPR/CPR.xsd
- **Sample XML:** https://www.dir.ca.gov/Public-Works/CPR/CPRSample.xml
- **Guidelines (V2.0):** https://www.dir.ca.gov/Public-Works/Guides/eCPR-XML-guidelines.pdf

---

## Future Enhancements

- [ ] Direct DIR eCPR portal upload (authenticated API)
- [ ] Prevailing wage rate database integration
- [ ] Bulk submission for multi-week payrolls
- [ ] Amendment/correction workflow UI
- [ ] QB Online OAuth2 full integration
- [ ] Multi-language support
- [ ] PDF report generation (A-1-131 form)
- [ ] SMS/email notifications on submission status
