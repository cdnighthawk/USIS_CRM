import argparse
import csv
import re
from datetime import datetime

from psycopg2.extras import execute_batch

from utils.db import get_db_connection


def clean(value):
    return (value or "").strip().strip('"').strip()


def norm_spaces(value):
    return re.sub(r"\s+", " ", clean(value))


def norm_key(value):
    return norm_spaces(value).lower()


def split_name(display_name):
    name = norm_spaces(display_name)
    if not name:
        return None, None

    parts = name.split(" ")
    if len(parts) == 1:
        return parts[0], None
    return parts[0], " ".join(parts[1:])


def parse_csv_rows(csv_path):
    """
    Source format is grouped by company:
    - Company row: lblCompanyNamePhone is populated, contact fields usually empty
    - Contact row: lblCompanyNamePhone empty, contact fields populated
    """
    parsed = []
    current_company = None

    with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)

        for row in reader:
            company_col = norm_spaces(row.get("lblCompanyNamePhone"))
            display_name = norm_spaces(row.get("ContactDisplayName"))
            title = norm_spaces(row.get("ContactTitle"))
            city = norm_spaces(row.get("ContactBusinessCity"))
            state = norm_spaces(row.get("ContactBusinessState"))
            business_phone = norm_spaces(row.get("ContactBusinessPhone"))
            mobile = norm_spaces(row.get("ContactMobile"))
            email = norm_spaces(row.get("ContactEmail"))

            if company_col:
                current_company = company_col

                # Some rows can include company-only data; keep as a seed row.
                parsed.append(
                    {
                        "company_name": current_company,
                        "company_phone": business_phone or None,
                        "company_city": city or None,
                        "company_state": state or None,
                        "contact_display_name": None,
                        "contact_title": None,
                        "contact_phone": None,
                        "contact_mobile": None,
                        "contact_email": None,
                    }
                )
                continue

            if not current_company:
                # Orphan row without a company context.
                continue

            if not any([display_name, title, city, state, business_phone, mobile, email]):
                continue

            parsed.append(
                {
                    "company_name": current_company,
                    "company_phone": business_phone or None,
                    "company_city": city or None,
                    "company_state": state or None,
                    "contact_display_name": display_name or None,
                    "contact_title": title or None,
                    "contact_phone": business_phone or None,
                    "contact_mobile": mobile or None,
                    "contact_email": email or None,
                }
            )

    return parsed


def dedupe_existing_companies(cur):
    # Build duplicate groups by normalized company name.
    cur.execute(
        """
        SELECT id, company_name
        FROM companies
        WHERE company_name IS NOT NULL AND TRIM(company_name) <> ''
        ORDER BY id ASC
        """
    )

    rows = cur.fetchall()
    groups = {}
    for company_id, company_name in rows:
        key = norm_key(company_name)
        if not key:
            continue
        groups.setdefault(key, []).append((company_id, company_name))

    merged_count = 0
    deleted_count = 0

    for _, items in groups.items():
        if len(items) < 2:
            continue

        keeper_id = items[0][0]
        duplicate_ids = [company_id for company_id, _ in items[1:]]

        cur.execute(
            "UPDATE contacts SET company_id = %s WHERE company_id = ANY(%s)",
            (keeper_id, duplicate_ids),
        )
        cur.execute(
            "UPDATE purchase_orders SET vendor_company_id = %s WHERE vendor_company_id = ANY(%s)",
            (keeper_id, duplicate_ids),
        )

        cur.execute("DELETE FROM companies WHERE id = ANY(%s)", (duplicate_ids,))

        merged_count += 1
        deleted_count += len(duplicate_ids)

    return merged_count, deleted_count


def dedupe_existing_contacts(cur):
    # Pass 1: email duplicates (global)
    cur.execute(
        """
        SELECT id, email
        FROM contacts
        WHERE email IS NOT NULL AND TRIM(email) <> ''
        ORDER BY id ASC
        """
    )

    by_email = {}
    for contact_id, email in cur.fetchall():
        key = norm_key(email)
        if not key:
            continue
        by_email.setdefault(key, []).append(contact_id)

    email_deleted = 0
    for _, ids in by_email.items():
        if len(ids) < 2:
            continue
        keeper = ids[0]
        dups = ids[1:]
        cur.execute("UPDATE purchase_orders SET vendor_contact_id = %s WHERE vendor_contact_id = ANY(%s)", (keeper, dups))
        cur.execute("DELETE FROM contacts WHERE id = ANY(%s)", (dups,))
        email_deleted += len(dups)

    # Pass 2: duplicates by (company_id + first_name + last_name), only for contacts with no email
    cur.execute(
        """
        SELECT id, company_id, first_name, last_name
        FROM contacts
        WHERE (email IS NULL OR TRIM(email) = '')
        ORDER BY id ASC
        """
    )

    by_name = {}
    for contact_id, company_id, first_name, last_name in cur.fetchall():
        key = (
            company_id,
            norm_key(first_name),
            norm_key(last_name),
        )
        if not any([key[1], key[2]]):
            continue
        by_name.setdefault(key, []).append(contact_id)

    name_deleted = 0
    for _, ids in by_name.items():
        if len(ids) < 2:
            continue
        keeper = ids[0]
        dups = ids[1:]
        cur.execute("UPDATE purchase_orders SET vendor_contact_id = %s WHERE vendor_contact_id = ANY(%s)", (keeper, dups))
        cur.execute("DELETE FROM contacts WHERE id = ANY(%s)", (dups,))
        name_deleted += len(dups)

    return email_deleted, name_deleted


def upsert_companies_and_contacts(cur, parsed_rows):
    cur.execute(
        """
        SELECT id, company_name, city, state, phone
        FROM companies
        """
    )

    company_by_key = {}
    for company_id, company_name, city, state, phone in cur.fetchall():
        key = norm_key(company_name)
        if key:
            company_by_key[key] = {
                "id": company_id,
                "company_name": company_name,
                "city": city,
                "state": state,
                "phone": phone,
            }

    cur.execute(
        """
        SELECT id, company_id, first_name, last_name, email
        FROM contacts
        """
    )

    existing_email_keys = set()
    existing_name_keys = set()

    for contact_id, company_id, first_name, last_name, email in cur.fetchall():
        _ = contact_id
        email_key = norm_key(email)
        if email_key:
            existing_email_keys.add(email_key)

        name_key = (company_id, norm_key(first_name), norm_key(last_name))
        if any([name_key[1], name_key[2]]):
            existing_name_keys.add(name_key)

    companies_created = 0
    companies_updated = 0
    contacts_to_insert = []
    contacts_inserted = 0

    imported_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")

    for row in parsed_rows:
        company_name = norm_spaces(row["company_name"])
        if not company_name:
            continue

        company_key = norm_key(company_name)
        company_phone = row.get("company_phone")
        company_city = row.get("company_city")
        company_state = row.get("company_state")

        company_id = None
        existing_company = company_by_key.get(company_key)

        if existing_company:
            company_id = existing_company["id"]

            # Backfill company fields if currently empty.
            update_city = company_city if company_city and not clean(existing_company.get("city")) else None
            update_state = company_state if company_state and not clean(existing_company.get("state")) else None
            update_phone = company_phone if company_phone and not clean(existing_company.get("phone")) else None

            if any([update_city, update_state, update_phone]):
                cur.execute(
                    """
                    UPDATE companies
                    SET city = COALESCE(%s, city),
                        state = COALESCE(%s, state),
                        phone = COALESCE(%s, phone),
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = %s
                    """,
                    (update_city, update_state, update_phone, company_id),
                )
                companies_updated += 1
        else:
            cur.execute(
                """
                INSERT INTO companies (
                    company_type,
                    company_name,
                    city,
                    state,
                    phone,
                    notes,
                    is_active,
                    created_at,
                    updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id
                """,
                (
                    "vendor",
                    company_name,
                    company_city,
                    company_state,
                    company_phone,
                    f"Imported from Sage grouped contacts CSV on {imported_at}",
                ),
            )
            company_id = cur.fetchone()[0]
            companies_created += 1

            company_by_key[company_key] = {
                "id": company_id,
                "company_name": company_name,
                "city": company_city,
                "state": company_state,
                "phone": company_phone,
            }

        display_name = row.get("contact_display_name")
        if not display_name:
            continue

        first_name, last_name = split_name(display_name)
        contact_email = clean(row.get("contact_email")) or None
        contact_phone = clean(row.get("contact_phone")) or None
        contact_mobile = clean(row.get("contact_mobile")) or None
        contact_title = clean(row.get("contact_title")) or None

        email_key = norm_key(contact_email)
        name_key = (company_id, norm_key(first_name), norm_key(last_name))

        if email_key and email_key in existing_email_keys:
            continue
        if (not email_key) and any([name_key[1], name_key[2]]) and name_key in existing_name_keys:
            continue

        contacts_to_insert.append(
            (
                company_id,
                "person",
                first_name,
                last_name,
                contact_title,
                contact_email,
                contact_phone,
                contact_mobile,
                f"Imported from Sage grouped contacts CSV on {imported_at}",
                True,
            )
        )

        if email_key:
            existing_email_keys.add(email_key)
        if any([name_key[1], name_key[2]]):
            existing_name_keys.add(name_key)

    if contacts_to_insert:
        execute_batch(
            cur,
            """
            INSERT INTO contacts (
                company_id,
                contact_type,
                first_name,
                last_name,
                job_title,
                email,
                phone,
                mobile,
                notes,
                is_active,
                created_at,
                updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """,
            contacts_to_insert,
            page_size=500,
        )
        contacts_inserted = len(contacts_to_insert)

    return companies_created, companies_updated, contacts_inserted


def main():
    parser = argparse.ArgumentParser(description="Import Sage grouped company/contact CSV into companies + contacts tables")
    parser.add_argument("--csv", required=True, help="Absolute path to CSV file")
    args = parser.parse_args()

    parsed_rows = parse_csv_rows(args.csv)
    if not parsed_rows:
        print("No parseable rows found in CSV.")
        return

    conn = None
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            # Pre-import dedupe
            company_groups_merged, companies_deleted = dedupe_existing_companies(cur)
            email_deleted, name_deleted = dedupe_existing_contacts(cur)

            # Import/upsert
            companies_created, companies_updated, contacts_inserted = upsert_companies_and_contacts(cur, parsed_rows)

            # Post-import dedupe (for collisions caused by new data)
            _, companies_deleted_post = dedupe_existing_companies(cur)
            email_deleted_post, name_deleted_post = dedupe_existing_contacts(cur)

        conn.commit()

        print("Sage contacts import complete.")
        print(f"Rows parsed: {len(parsed_rows)}")
        print(f"Companies created: {companies_created}")
        print(f"Companies updated: {companies_updated}")
        print(f"Contacts inserted: {contacts_inserted}")
        print(f"Duplicate company groups merged (pre): {company_groups_merged}")
        print(f"Duplicate companies removed (pre): {companies_deleted}")
        print(f"Duplicate contacts removed by email (pre): {email_deleted}")
        print(f"Duplicate contacts removed by name+company (pre): {name_deleted}")
        print(f"Duplicate companies removed (post): {companies_deleted_post}")
        print(f"Duplicate contacts removed by email (post): {email_deleted_post}")
        print(f"Duplicate contacts removed by name+company (post): {name_deleted_post}")

    except Exception as exc:
        if conn:
            conn.rollback()
        print(f"Import failed: {exc}")
        raise
    finally:
        if conn:
            conn.close()


if __name__ == "__main__":
    main()
