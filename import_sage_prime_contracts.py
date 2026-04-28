import csv
import json
from collections import defaultdict
from datetime import datetime, timedelta

import psycopg2
from psycopg2.extras import execute_values

CSV_PATH = r"C:\Users\Administrator\Desktop\corecon_transactiondetailsapi_export20260331_123656pm.csv"
DB_CONFIG = {
    "host": "localhost",
    "database": "CRM",
    "user": "postgres",
    "password": "Cosette1!2",
}
BACKUP_TABLE = "projects_backup_20260331_sage_prime_import"


def parse_decimal(value: str) -> float:
    try:
        return float((value or "").replace(",", ""))
    except Exception:
        return 0.0


def parse_date(value: str):
    value = (value or "").strip()
    if not value or value.startswith("01/01/0001"):
        return None

    for fmt in ("%m/%d/%Y %H:%M", "%m/%d/%Y %H:%M:%S", "%m/%d/%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    return None


def infer_market_sector(title: str, owner: str) -> str:
    text = f"{title} {owner}".lower()
    rules = [
        ("retail", ["costco", "wholesale", "ddc"]),
        ("government", ["va ", "uscg", "capitol", "civic", "city", "county", "macdill", "annex", "government"]),
        ("healthcare", ["hospital", "health", "psych", "cath lab", "medical", "acute care"]),
        ("education", ["high school", "school", "university", "ucsd", "uc merced", "student housing", "education"]),
        ("aviation", ["aerospace"]),
    ]
    for sector, keywords in rules:
        if any(keyword in text for keyword in keywords):
            return sector.title()
    return "Commercial"


def infer_location(title: str, owner: str):
    text = f"{title} {owner}".lower()
    mappings = [
        (("fresno",), ("Fresno", "CA")),
        (("tracy",), ("Tracy", "CA")),
        (("davis",), ("Davis", "CA")),
        (("mammoth",), ("Mammoth Lakes", "CA")),
        (("key west",), ("Key West", "FL")),
        (("macdill",), ("Tampa", "FL")),
        (("merced",), ("Merced", "CA")),
        (("ucsd",), ("San Diego", "CA")),
        (("lluch",), ("Loma Linda", "CA")),
        (("capitol",), ("Sacramento", "CA")),
    ]
    for keywords, result in mappings:
        if any(keyword in text for keyword in keywords):
            return result
    return ("TBD", "CA")


def infer_trade(subjects):
    text = " ".join(subjects).lower()
    rules = [
        ("Specialties", ["partition", "accessories", "specialties", "wall protection"]),
        ("Electrical", ["electrical", "lighting", "power"]),
        ("Mechanical", ["hvac", "mechanical", "air", "heating", "cooling"]),
        ("Plumbing", ["plumbing", "fixture"]),
        ("Concrete", ["concrete"]),
        ("Masonry", ["masonry"]),
        ("Doors / Openings", ["door", "glazing", "window", "opening"]),
        ("Site Work", ["site", "grading", "paving", "landscape"]),
    ]
    for trade, keywords in rules:
        if any(keyword in text for keyword in keywords):
            return trade
    return "Prime Contract"


def first_non_empty(*values):
    for value in values:
        if value:
            return value
    return ""


def load_projects():
    grouped = {}
    with open(CSV_PATH, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            key = (row["ProjectNumber"].strip(), row["ProjectTitle"].strip())
            if key not in grouped:
                grouped[key] = {
                    "project_number": row["ProjectNumber"].strip(),
                    "project_name": row["ProjectTitle"].strip(),
                    "sage_project_id": row["ProjectId"].strip(),
                    "client_name": row["OwnerCompanyName"].strip(),
                    "owner_company_name": row["OwnerCompanyName"].strip(),
                    "owner_contact": row["OwnerContact"].strip(),
                    "prime_company_name": row["PrimeCompanyName"].strip(),
                    "prime_contact": first_non_empty(row["PrimeContact"].strip(), row["ProjectPMContactName"].strip()),
                    "prime_contract_numbers": set(),
                    "prime_contract_subjects": set(),
                    "prime_contract_status": row["PrimeContractStatus"].strip() or "Approved",
                    "prime_contract_billing_type": row["PrimeContractBillingTypeValue"].strip() or "Fixed Lump Sum",
                    "issue_dates": [],
                    "approval_dates": [],
                    "finish_dates": [],
                    "estimated_value": 0.0,
                    "prime_contract_change_order_total": 0.0,
                    "job_cost_codes": set(),
                    "description_lines": [],
                }

            project = grouped[key]
            project["prime_contract_numbers"].add(row["PrimeContractNumber"].strip())
            project["prime_contract_subjects"].add(row["PrimeContractSubject"].strip())
            if row.get("JobCostCode"):
                project["job_cost_codes"].add(row["JobCostCode"].strip())
            if row.get("TransactionItemDescription"):
                project["description_lines"].append(row["TransactionItemDescription"].strip())

            amount = parse_decimal(row.get("TransactionItemTotal"))
            project["estimated_value"] += amount
            if row.get("COId"):
                project["prime_contract_change_order_total"] += amount

            issue_date = parse_date(row.get("PrimeContractIssueDateOrgLocal"))
            if issue_date:
                project["issue_dates"].append(issue_date)

            approval_date = parse_date(row.get("PrimeContractApprovalDateOrgLocal"))
            if approval_date:
                project["approval_dates"].append(approval_date)

            finish_date = parse_date(row.get("PrimeContractEstFinishDateOrgLocal")) or parse_date(row.get("ProjectEstFinishDateOrgLocal"))
            if finish_date:
                project["finish_dates"].append(finish_date)

    records = []
    for project in grouped.values():
        title = project["project_name"]
        owner = project["owner_company_name"]
        city, state = infer_location(title, owner)
        approval_date = max(project["approval_dates"]) if project["approval_dates"] else None
        issue_date = min(project["issue_dates"]) if project["issue_dates"] else approval_date
        due_date = max(project["finish_dates"]) if project["finish_dates"] else ((approval_date or issue_date) + timedelta(days=180) if (approval_date or issue_date) else datetime(2026, 12, 31).date())
        subjects = sorted(x for x in project["prime_contract_subjects"] if x)
        contracts = sorted(x for x in project["prime_contract_numbers"] if x)
        cost_codes = sorted(x for x in project["job_cost_codes"] if x)

        description = {
            "source": "SAGE Prime Contract export",
            "prime_contract_numbers": contracts,
            "prime_contract_subjects": subjects,
            "owner_contact": project["owner_contact"],
            "prime_contact": project["prime_contact"],
            "job_cost_codes": cost_codes,
            "transaction_item_examples": sorted(set(x for x in project["description_lines"] if x))[:10],
        }

        records.append(
            {
                "project_number": project["project_number"],
                "project_name": title,
                "client_name": owner or project["prime_company_name"],
                "location": title,
                "location_city": city,
                "location_state": state,
                "trade": infer_trade(subjects),
                "market_sector": infer_market_sector(title, owner),
                "architect": "",
                "engineer": "",
                "estimated_value": round(project["estimated_value"], 2),
                "due_date": due_date,
                "status": "active",
                "submission_state": "active",
                "outcome_state": "won",
                "win_probability": 100,
                "priority": "high" if owner and any(x in owner.lower() for x in ["va", "uscg", "university", "hospital", "school"]) else "medium",
                "assigned_estimator": project["prime_contact"] or None,
                "project_stage": "active",
                "owner_company_name": owner,
                "owner_contact": project["owner_contact"],
                "prime_company_name": project["prime_company_name"],
                "prime_contact": project["prime_contact"],
                "prime_contract_numbers": json.dumps(contracts),
                "prime_contract_subjects": json.dumps(subjects),
                "prime_contract_status": project["prime_contract_status"],
                "prime_contract_billing_type": project["prime_contract_billing_type"],
                "prime_contract_issue_date": issue_date,
                "prime_contract_approval_date": approval_date,
                "prime_contract_amount": round(project["estimated_value"], 2),
                "prime_contract_change_order_total": round(project["prime_contract_change_order_total"], 2),
                "sage_project_id": int(project["sage_project_id"]) if project["sage_project_id"] else None,
                "sage_job_cost_codes": json.dumps(cost_codes),
                "description": json.dumps(description),
            }
        )
    return records


def main():
    records = load_projects()
    conn = psycopg2.connect(**DB_CONFIG)
    conn.autocommit = False
    cur = conn.cursor()

    cur.execute(f"DROP TABLE IF EXISTS {BACKUP_TABLE}")
    cur.execute(f"CREATE TABLE {BACKUP_TABLE} AS TABLE projects WITH NO DATA")
    cur.execute(f"INSERT INTO {BACKUP_TABLE} SELECT * FROM projects")

    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_company_name TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_contact TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_company_name TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contact TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_numbers TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_subjects TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_status TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_billing_type TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_issue_date DATE")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_approval_date DATE")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_amount NUMERIC(14,2)")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_change_order_total NUMERIC(14,2)")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS sage_project_id INTEGER")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS sage_job_cost_codes TEXT")
    cur.execute("ALTER TABLE projects ADD COLUMN IF NOT EXISTS prime_contract_snapshot TEXT")

    cur.execute("DELETE FROM projects WHERE project_number LIKE 'PROJ-2025-%'")
    imported_numbers = [record['project_number'] for record in records]
    cur.execute("DELETE FROM projects WHERE project_number = ANY(%s)", (imported_numbers,))

    insert_sql = """
        INSERT INTO projects (
            project_number, project_name, client_name, location, location_city, location_state,
            trade, market_sector, architect, engineer, estimated_value, due_date, status,
            submission_state, outcome_state, win_probability, priority, assigned_estimator,
            created_at, updated_at, project_stage, owner_company_name, owner_contact,
            prime_company_name, prime_contact, prime_contract_numbers, prime_contract_subjects,
            prime_contract_status, prime_contract_billing_type, prime_contract_issue_date,
            prime_contract_approval_date, prime_contract_amount, prime_contract_change_order_total,
            sage_project_id, sage_job_cost_codes, prime_contract_snapshot
        ) VALUES %s
    """

    values = [(
        record["project_number"],
        record["project_name"],
        record["client_name"],
        record["location"],
        record["location_city"],
        record["location_state"],
        record["trade"],
        record["market_sector"],
        record["architect"],
        record["engineer"],
        record["estimated_value"],
        record["due_date"],
        record["status"],
        record["submission_state"],
        record["outcome_state"],
        record["win_probability"],
        record["priority"],
        record["assigned_estimator"],
        datetime.now(),
        datetime.now(),
        record["project_stage"],
        record["owner_company_name"],
        record["owner_contact"],
        record["prime_company_name"],
        record["prime_contact"],
        record["prime_contract_numbers"],
        record["prime_contract_subjects"],
        record["prime_contract_status"],
        record["prime_contract_billing_type"],
        record["prime_contract_issue_date"],
        record["prime_contract_approval_date"],
        record["prime_contract_amount"],
        record["prime_contract_change_order_total"],
        record["sage_project_id"],
        record["sage_job_cost_codes"],
        record["description"],
    ) for record in records]

    execute_values(cur, insert_sql, values)
    conn.commit()

    cur.execute("SELECT COUNT(*) FROM projects")
    total_projects = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM projects WHERE project_stage = 'active'")
    active_projects = cur.fetchone()[0]
    cur.execute("SELECT project_number, project_name, client_name, estimated_value FROM projects ORDER BY project_number")
    sample = cur.fetchall()

    cur.close()
    conn.close()

    print(f"Imported {len(records)} Sage projects.")
    print(f"Backup table: {BACKUP_TABLE}")
    print(f"Total projects now: {total_projects}")
    print(f"Active projects now: {active_projects}")
    print("Sample imported rows:")
    for row in sample[:10]:
        print(row)


if __name__ == "__main__":
    main()
