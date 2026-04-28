# DIR eCPR Integration Guide

How to integrate the DIR eCPR module into your workflow.

## System Requirements

- Python 3.9+
- Flask 2.0+
- PostgreSQL 12+
- psycopg2-binary

## Installation

The module is already included in the backend. To verify:

```bash
cd d:\CRM-New\usis-crm\backend
python -c "from dir_ecpr.routes import dir_ecpr_bp; print('✓ Module loaded')"
```

## Database Setup

### Option 1: Automatic (Recommended)

The schema auto-initializes on app startup:

```bash
python app.py
# Check logs for: "✓ DIR eCPR schema initialized successfully"
```

### Option 2: Manual

```bash
python << 'EOF'
import psycopg2
from dir_ecpr.schema import init_dir_schema

db = psycopg2.connect(
    dbname="CRM",
    user="postgres",
    password="your_password",
    host="localhost"
)
init_dir_schema(db)
EOF
```

## Running the Backend

```bash
cd d:\CRM-New\usis-crm\backend
python app.py
```

Expected output:
```
WARNING in flask_cors.core: CORS settings will be overridden by another CORS call in core.projects
... [other startup logs] ...
 * Running on http://127.0.0.1:5000
```

Verify module loaded:
```bash
curl http://localhost:5000/api/dir-ecpr/test
# Should return: {"status": "ok", ...}
```

## Loading Sample Data

For testing without QB connection:

```bash
python << 'EOF'
import psycopg2
from dir_ecpr.sample_loader import load_sample_payroll_data

db = psycopg2.connect(
    dbname="CRM",
    user="postgres",
    password="your_password",
    host="localhost"
)

submission_id = load_sample_payroll_data(db)
print(f"Sample data loaded: submission #{submission_id}")
db.close()
EOF
```

This creates:
- Contractor: Happy Contractor (FEIN 123456789)
- Project: City of Oakland (Project ID 98765)
- 3 employees with full payroll data
- 1 submission record

## Testing the API

### 1. Verify Module Health

```bash
curl http://localhost:5000/api/dir-ecpr/test
```

### 2. Get Sample Data

```bash
curl "http://localhost:5000/api/dir-ecpr/sample-data/2026-03-14"
```

### 3. Generate XML

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/generate-xml \
  -H "Content-Type: application/json" \
  -d @payload.json
```

See [QUICKSTART.md](QUICKSTART.md) for example payload.

### 4. Validate Data

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/validate \
  -H "Content-Type: application/json" \
  -d @payload.json
```

## Connecting to QuickBooks

### QuickBooks Desktop Setup

1. **Install QuickBooks Web Connector (QBWC)**
   - Download from Intuit Marketplace
   - Configure to point to your QB file
   - Set service URL to `http://localhost:8000` (or your service URL)

2. **Register App with Intuit Developer**
   - Go to https://developer.intuit.com
   - Create app credentials
   - Note: Signing certificate (optional but recommended)

3. **Implement QB Extractor**
   - Use `QBDesktopExtractor` class in `qb_extractor.py`
   - Implement qbXML queries for:
     - Employee list
     - Time tracking by job
     - Payroll checks
     - Customer/Job list

4. **Environment Variables**
   ```bash
   export QBWC_URL=http://localhost:8000
   export QB_TIMEOUT=30
   ```

### QuickBooks Online Setup

1. **Register App with Intuit Developer**
   - Go to https://developer.intuit.com
   - Create OAuth2 credentials
   - Set redirect URI: `http://localhost:5000/auth/quickbooks/callback`

2. **Configure OAuth2**
   ```bash
   export QB_CLIENT_ID=your_client_id
   export QB_CLIENT_SECRET=your_client_secret
   export QB_REALM_ID=your_realm_id
   ```

3. **Implement QB Extractor**
   - Use `QBOnlineExtractor` class
   - Implement REST API queries for:
     - `/Employee`
     - `/TimeActivity`
     - `/Customer` (for jobs)
     - `/CheckPayment` or equivalent

## Setting Up Payroll Item Mappings

QuickBooks payroll items/classes must map to DIR work classifications.

### Add Mapping via SQL

```sql
INSERT INTO qb_payroll_item_mappings 
(qb_item_code, qb_item_name, dir_work_classification, contractor_id)
VALUES
  ('LABOR', 'Laborer', 'Laborer', 1),
  ('CARP', 'Carpenter', 'Carpenter', 1),
  ('EQUIP', 'Equipment Operator', 'Equipment Operator', 1),
  ('IRON', 'Iron Worker', 'Iron Worker', 1),
  ('ELECTRICIAN', 'Electrician', 'Electrician', 1),
  ('PLUMBER', 'Plumber', 'Plumber', 1);
```

### Add via API (Future)

```bash
curl -X POST http://localhost:5000/api/dir-ecpr/mappings \
  -H "Content-Type: application/json" \
  -d '{
    "qb_item_code": "CARP",
    "qb_item_name": "Carpenter",
    "dir_work_classification": "Carpenter"
  }'
```

## Setting Up Contractors & Projects

### Add Contractor via SQL

```sql
INSERT INTO dir_contractors 
(company_name, fein, pwcr_number, license_type, license_num, 
 street, city, state, zip_code, insurance_num, email)
VALUES (
  'Your Company Name',
  '123456789',
  '0123456789',  -- or 'NA'
  'CSLB',
  '1234567',
  '999 Main St',
  'Oakland',
  'CA',
  '94612',
  'WC123456789',
  'contact@company.com'
);
```

### Add Project via SQL

```sql
INSERT INTO dir_projects 
(dlse_project_id, contract_agency, awarding_body_id, project_num, contract_id)
VALUES (
  '98765',
  'City of Oakland',
  '1234',
  '2024-001',
  'ABC-123'
);
```

## Automating Weekly Submissions

### Schedule Sync Script

Create `dir_ecpr_sync.py`:

```python
#!/usr/bin/env python
"""
Weekly DIR eCPR submission script.
Run via cron: 0 9 * * MON /path/to/dir_ecpr_sync.py
"""

import psycopg2
from datetime import date, timedelta
from dir_ecpr.qb_extractor import QBDesktopExtractor
from dir_ecpr.xml_generator import ECPRXMLGenerator
# ... imports ...

# 1. Connect to QB
qb = QBDesktopExtractor()

# 2. Get current week ending (Friday)
today = date.today()
days_to_friday = 4 - today.weekday()
week_ending = today + timedelta(days=days_to_friday)

# 3. Extract payroll
employees = qb.get_employees()
payroll_entries = qb.get_payroll_entries(week_ending)

# 4. Build submission data
# ... transform QB data to model format ...

# 5. Generate XML
generator = ECPRXMLGenerator()
xml = generator.generate_xml(contractor, project, submission)

# 6. Save to file
filename = f"ecpr_{week_ending}.xml"
with open(filename, 'w') as f:
    f.write(xml)

# 7. Log submission
print(f"✓ Generated {filename}")

# 8. Upload to DIR (manual or API)
# ... DIR portal upload logic ...
```

### Cron Schedule

```bash
# Run every Monday at 9 AM
0 9 * * MON /usr/local/bin/python /path/to/dir_ecpr_sync.py
```

## Monitoring & Logging

### Check API Status

```bash
curl -s http://localhost:5000/api/dir-ecpr/test | jq .
```

### View Logs

```bash
tail -f usis-crm/backend/logs/backend.log | grep dir-ecpr
```

### Query Submission History

```sql
SELECT 
    s.submission_id,
    s.week_ending,
    s.submission_status,
    COUNT(r.record_id) as employee_count
FROM dir_payroll_submissions s
LEFT JOIN dir_payroll_records r ON s.submission_id = r.submission_id
GROUP BY s.submission_id
ORDER BY s.week_ending DESC;
```

## Error Handling

### Common Issues

**Issue:** `Module not found: dir_ecpr`
```
Solution: Ensure you're in usis-crm/backend directory
cd d:\CRM-New\usis-crm\backend
```

**Issue:** `Database table does not exist`
```
Solution: Run schema initialization
python -c "from dir_ecpr.schema import init_dir_schema; ..."
```

**Issue:** `QB connection failed`
```
Solution: Check QBWC is running and configured
Check QBWC_URL environment variable
```

**Issue:** `XML validation failed`
```
Solution: Check JSON payload format against /api/dir-ecpr/example
Verify all required fields are present
Check SSN and date formats
```

## Next: Build Frontend UI

The backend API is complete. Next step is building the user interface.

### Frontend Workflow

1. **Project Selection**
   - List all `dir_projects` from database
   - User selects one

2. **Week Ending Date**
   - Date picker (default to Friday)
   - Show available payroll data for week

3. **Employee/Classification Review**
   - List employees from QB
   - Show classification mappings
   - Allow user to override classifications
   - Flag any prevailing wage warnings

4. **XML Preview**
   - Show generated XML in read-only editor
   - Display validation summary

5. **Download/Submit**
   - Download button: `/api/dir-ecpr/submissions/<id>/download`
   - Submit button: Upload to DIR portal (manual or API)
   - Track submission status

### Technology Recommendations

- **Framework:** React or Vue.js (both work well with Flask backend)
- **UI Library:** Material-UI, Bootstrap, or Tailwind CSS
- **State Management:** Redux (React) or Vuex (Vue)
- **API Client:** Axios or fetch API

### Sample Frontend Component (React)

```jsx
import React, { useState } from 'react';
import axios from 'axios';

function ECPRForm() {
  const [project, setProject] = useState(null);
  const [weekEnding, setWeekEnding] = useState(new Date());
  const [xml, setXml] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const resp = await axios.post('/api/dir-ecpr/generate-xml', {
        project_id: project.id,
        week_ending: weekEnding.toISOString().split('T')[0],
        // ... rest of payload
      });
      setXml(resp.data.xml);
    } catch (err) {
      alert('Error: ' + err.response.data.error);
    }
    setLoading(false);
  };

  return (
    <div>
      {/* Project selector, date picker, etc. */}
      <button onClick={handleGenerate} disabled={loading}>
        {loading ? 'Generating...' : 'Generate XML'}
      </button>
      {xml && (
        <div>
          <textarea readOnly value={xml} />
          <a href={`/api/dir-ecpr/submissions/latest/download`}>
            Download XML
          </a>
        </div>
      )}
    </div>
  );
}

export default ECPRForm;
```

## Deployment Checklist

- [ ] Database schema initialized
- [ ] Sample data loaded for testing
- [ ] API endpoints responding
- [ ] QB connector configured (Desktop or Online)
- [ ] Payroll item mappings created
- [ ] Contractors & projects added
- [ ] Weekly sync script configured
- [ ] Logging & monitoring set up
- [ ] Error handling tested
- [ ] Frontend UI built & integrated
- [ ] User documentation created
- [ ] Training completed
- [ ] Go-live!

## Support

For issues or questions:
1. Check [README.md](README.md) for API documentation
2. Review [QUICKSTART.md](QUICKSTART.md) for examples
3. Check logs in `usis-crm/backend/logs/backend.log`
4. Contact development team with specific error messages

---

**Ready to integrate? Start with database setup, then test the API with sample data!**
