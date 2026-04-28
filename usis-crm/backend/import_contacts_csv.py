import argparse
import csv
from datetime import datetime

from psycopg2.extras import execute_batch

from utils.db import get_db_connection


def normalize(value):
    return (value or '').strip()


def lower(value):
    return normalize(value).lower()


def main():
    parser = argparse.ArgumentParser(description='Import contacts from CSV into contacts table')
    parser.add_argument('--csv', required=True, help='Absolute path to CSV file')
    args = parser.parse_args()

    rows_to_insert = []
    imported_at = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')

    conn = None
    try:
        conn = get_db_connection()

        existing_emails = set()
        existing_keys = set()

        with conn.cursor() as cur:
            cur.execute('SELECT first_name, last_name, company_name, email FROM contacts')
            for first_name, last_name, company_name, email in cur.fetchall():
                e = lower(email)
                if e:
                    existing_emails.add(e)
                key = (lower(first_name), lower(last_name), lower(company_name))
                if any(key):
                    existing_keys.add(key)

        with open(args.csv, 'r', encoding='utf-8-sig', newline='') as f:
            reader = csv.DictReader(f)
            for row in reader:
                first_name = normalize(row.get('First Name'))
                last_name = normalize(row.get('Last Name'))
                email = normalize(row.get('Email'))
                phone = normalize(row.get('Phone Number'))
                company_name = normalize(row.get('Company Name'))
                lead_status = normalize(row.get('Lead Status'))

                if not any([first_name, last_name, email, phone, company_name]):
                    continue

                email_key = email.lower()
                identity_key = (first_name.lower(), last_name.lower(), company_name.lower())

                if email_key and email_key in existing_emails:
                    continue
                if not email_key and any(identity_key) and identity_key in existing_keys:
                    continue

                note = f'Imported from HubSpot CSV on {imported_at}'
                if lead_status:
                    note += f'. Lead Status: {lead_status}'

                rows_to_insert.append((
                    'other',
                    company_name or None,
                    first_name or None,
                    last_name or None,
                    email or None,
                    phone or None,
                    None,
                    note,
                    True,
                ))

                if email_key:
                    existing_emails.add(email_key)
                if any(identity_key):
                    existing_keys.add(identity_key)

        if not rows_to_insert:
            print('No new contacts to import.')
            return

        with conn.cursor() as cur:
            execute_batch(
                cur,
                '''
                INSERT INTO contacts (
                    contact_type,
                    company_name,
                    first_name,
                    last_name,
                    email,
                    phone,
                    mobile,
                    notes,
                    is_active,
                    created_at,
                    updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                ''',
                rows_to_insert,
                page_size=500,
            )
        conn.commit()
        print(f'Imported {len(rows_to_insert)} contacts successfully.')

    except Exception as e:
        if conn:
            conn.rollback()
        print(f'Import failed: {e}')
        raise
    finally:
        if conn:
            conn.close()


if __name__ == '__main__':
    main()
