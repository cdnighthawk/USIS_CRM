#!/usr/bin/env python3
"""
Load and display sample CRM leads data
Reads from test_leads.csv without requiring a database
"""

import csv
import os
from pathlib import Path

print('\n🚀 CRM Sample Leads Loader\n')

# Read CSV file
csv_path = Path(__file__).parent / 'test_leads.csv'
leads = []

with open(csv_path, 'r') as f:
    reader = csv.DictReader(f)
    leads = list(reader)

print(f'📋 Headers: {", ".join(leads[0].keys())}\n')
print(f'📦 Found {len(leads)} sample leads:\n')
print('─' * 100)

# Display leads
for i, lead in enumerate(leads, 1):
    print(f'\n{i}. {lead["name"]}')
    print(f'   Project ID:      {lead["project_id"]}')
    print(f'   Client:          {lead["client"]}')
    print(f'   Status:          {lead["status"]}')
    print(f'   Submission:      {lead["submission_state"]}')

print('\n' + '─' * 100)
print(f'\n✅ Sample data loaded successfully!\n')

# Show next steps
print('📌 Next steps to load into database:')
print('   1. Start PostgreSQL service')
print('   2. Create databases: crmdb and crm_leads')
print('   3. Load schema: psql -U postgres -d crm_leads -f projects_schema.sql')
print('   4. Load sample data: psql -U postgres -d crm_leads -f leads_data.sql\n')
