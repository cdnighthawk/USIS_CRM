# DIR eCPR - Quick Start Guide

Get up and running with the DIR eCPR automation feature in 5 minutes.

## What This Does

Automates California DIR (Department of Industrial Relations) Certified Payroll Reporting:

1. **Pull payroll data** from QuickBooks (sample data included for testing)
2. **Validate** against all DIR requirements
3. **Generate XML** that passes DIR schema validation
4. **Download** and submit to DIR eCPR portal

## Step 1: Verify Module is Loaded

```bash
curl http://localhost:5000/api/dir-ecpr/test
```

**Expected response:**
```json
{
  "status": "ok",
  "message": "DIR eCPR module loaded",
  "version": "1.0",
  "endpoints": { ... }
}
```

If not running, start the backend:
```bash
cd usis-crm/backend
python app.py
```

## Step 2: Fetch Sample Data

Test with realistic sample payroll data (no QB connection required):

```bash
curl "http://localhost:5000/api/dir-ecpr/sample-data/2026-03-14"
```

**Response includes:**
- 3 sample employees (John Smith, Maria Garcia, Robert Johnson)
- Their payroll entries for the week
- Job references (City of Oakland Water Treatment Plant, etc.)

## Step 3: Get Example Payload

```bash
curl http://localhost:5000/api/dir-ecpr/example
```

This shows the exact JSON structure needed for XML generation.

## Step 4: Generate Your First XML

**Option A: Use Sample Data (No Setup Required)**

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/generate-xml \
  -H "Content-Type: application/json" \
  -d '{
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
        "check_num": "1001"
      }
    ]
  }'
```

**Expected response (success):**
```json
{
  "status": "success",
  "filename": "6789_98765_031426.xml",
  "xml": "<CPR:eCPR xmlns:CPR=\"http://www.dir.ca.gov/dlse/CPR-Prod-Test/CPR.xsd\">...",
  "validation_errors": [],
  "message": "XML generated successfully"
}
```

## Step 5: Validate Data Before Generating XML

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/validate \
  -H "Content-Type: application/json" \
  -d @payload.json
```

**Response (valid):**
```json
{
  "valid": true,
  "errors": []
}
```

**Response (invalid):**
```json
{
  "valid": false,
  "errors": [
    "John Smith: Employee SSN must be 9 digits, got '12345678'",
    "Work classification required"
  ]
}
```

---

## Understanding the XML Output

Generated XML follows the official DIR schema (CPR.xsd V1.3):

```xml
<CPR:eCPR xmlns:CPR="http://www.dir.ca.gov/dlse/CPR-Prod-Test/CPR.xsd">
  <CPR:contractorInfo>
    <CPR:contractorName>Happy Contractor</CPR:contractorName>
    <CPR:contractorFEIN>123456789</CPR:contractorFEIN>
    ...
  </CPR:contractorInfo>
  <CPR:projectInfo>
    <CPR:projectID>98765</CPR:projectID>
    <CPR:contractAgency>City of Oakland</CPR:contractAgency>
    ...
  </CPR:projectInfo>
  <CPR:payrollInfo>
    <CPR:forWeekEnding>2026-03-14</CPR:forWeekEnding>
    <CPR:statementOfNP>false</CPR:statementOfNP>
    <CPR:employees>
      <CPR:employee>
        <CPR:name id="123456789::JOHN SMITH">John Smith</CPR:name>
        ...
      </CPR:employee>
    </CPR:employees>
  </CPR:payrollInfo>
</CPR:eCPR>
```

**Filename format:** `Last4FEIN_ProjectID_WeekEndingMMDDYY.xml`
- Example: `6789_98765_031426.xml` (FEIN ends in 6789, Project 98765, Week ending 03/14/26)

---

## Common Tasks

### Add New Employees

Edit the `employees` array in your JSON payload:

```json
{
  "employees": [
    { "name": "John Smith", ... },
    { "name": "Maria Garcia", ... },
    { "name": "Add More Here", ... }
  ]
}
```

### Handle Overtime & Double-Time

Set `daily_hours` arrays (one value per day of week):

```json
"daily_hours": {
  "straight": [8.0, 8.0, 8.0, 8.0, 8.0, 0.0, 0.0],
  "overtime": [0.0, 0.0, 0.0, 0.0, 0.0, 4.0, 4.0],  // Saturday & Sunday OT
  "doubletime": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
}
```

### Statement of Non-Performance

If no work for the week, set:

```json
{
  "week_ending": "2026-03-14",
  "statement_of_np": true,
  "employees": []  // Empty array for non-performance
}
```

### Check Different Week

Just change the date:

```bash
curl "http://localhost:5000/api/dir-ecpr/sample-data/2026-03-21"
```

---

## Troubleshooting

### `Module not found` error
Make sure you're in the correct directory:
```bash
cd d:\CRM-New\usis-crm\backend
```

### `Invalid email format`
Email in contractor info must be valid:
```json
"email": "john@broadway.com"  // ✓ Valid
"email": "john.broadway.com"  // ✗ Invalid (missing @)
```

### `SSN must be 9 digits`
Ensure SSN has no dashes or spaces:
```json
"ssn": "123456789"     // ✓ Valid
"ssn": "123-45-6789"   // ✗ Invalid (has dashes)
```

### `State must be 2-letter uppercase`
Use standard US state codes:
```json
"state": "CA"      // ✓ Valid
"state": "ca"      // ✗ Invalid (lowercase)
"state": "CAL"     // ✗ Invalid (3 letters)
```

### JSON Parse Error
Ensure valid JSON format:
```bash
# ✗ Wrong (trailing comma)
curl -d '{"key": "value",}'

# ✓ Correct
curl -d '{"key": "value"}'
```

---

## Next Steps

1. **Connect to QuickBooks** – Set up QB Desktop (QBWC) or QB Online (OAuth) connector
2. **Set up Database** – Create contractors, projects, and employee mappings in database
3. **Automate Weekly Submissions** – Schedule script to pull QB data and generate XML
4. **Submit to DIR** – Upload generated XML to DIR eCPR portal (https://services.dir.ca.gov/eCPRClient/)
5. **Track Submissions** – Monitor status and amendments in submission history

---

## Need Help?

- **API Documentation:** See [README.md](README.md)
- **Official DIR Guidelines:** https://www.dir.ca.gov/Public-Works/Guides/eCPR-XML-guidelines.pdf
- **DIR eCPR Portal:** https://services.dir.ca.gov/eCPRClient/
- **Report Issues:** Contact your CRM development team
