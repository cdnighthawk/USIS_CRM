#!/usr/bin/env python3
"""Create or update a beta field crew user with limited permissions.

Usage examples:
  python create_field_crew_user.py --email crew1@example.com --full-name "Temecula Crew 1" --password "ChangeMe123!" \
      --username crew1

  python create_field_crew_user.py --email foreman@example.com --full-name "Foreman One" --password "ChangeMe123!" --project-manager
"""

from __future__ import annotations

import argparse
import json
import os
from dataclasses import dataclass
from typing import Optional

import psycopg2
from psycopg2 import sql
from werkzeug.security import generate_password_hash

DEFAULT_LIMITED_TABS = [
    'projects',
    'documents',
    'rfis',
    'submittals',
    'quality',
    'schedule',
    'timesheets',
]


@dataclass
class DbConfig:
    dsn: Optional[str] = None
    host: str = 'localhost'
    port: str = '5432'
    dbname: str = 'CRM'
    user: str = 'postgres'
    password: str = ''


def get_db_config() -> DbConfig:
    return DbConfig(
        dsn=os.getenv('DATABASE_URL') or os.getenv('DB_URL') or None,
        host=os.getenv('DB_HOST', 'localhost'),
        port=os.getenv('DB_PORT', '5432'),
        dbname=os.getenv('DB_NAME', 'CRM'),
        user=os.getenv('DB_USER', 'postgres'),
        password=os.getenv('DB_PASSWORD', ''),
    )


def connect_db():
    cfg = get_db_config()
    if cfg.dsn:
        return psycopg2.connect(cfg.dsn)
    return psycopg2.connect(
        host=cfg.host,
        port=cfg.port,
        database=cfg.dbname,
        user=cfg.user,
        password=cfg.password,
    )


def ensure_users_table(conn) -> None:
    with conn.cursor() as cur:
        cur.execute(
            '''
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                email VARCHAR(255) NOT NULL UNIQUE,
                username VARCHAR(50) NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                full_name VARCHAR(255) NOT NULL,
                role VARCHAR(20) DEFAULT 'standard',
                permissions JSONB DEFAULT '{"tabs": ["projects", "estimates", "rfps", "documents", "rfis", "submittals", "procurement", "financials", "reports", "materials", "contacts"]}'::jsonb,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            '''
        )
        cur.execute('CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)')
        cur.execute('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)')


def normalize_username(value: str) -> str:
    allowed = ''.join(ch for ch in value.lower().strip() if ch.isalnum() or ch in '._-')
    return allowed[:50]


def create_or_update_user(conn, *, email: str, username: str, full_name: str, password: str, role: str, tabs: list[str]) -> None:
    permissions = json.dumps({'tabs': tabs})
    with conn.cursor() as cur:
        cur.execute('SELECT id FROM users WHERE LOWER(email) = LOWER(%s) OR LOWER(username) = LOWER(%s)', (email, username))
        row = cur.fetchone()
        password_hash = generate_password_hash(password)
        if row:
            user_id = row[0]
            cur.execute(
                '''
                UPDATE users
                SET email = %s,
                    username = %s,
                    full_name = %s,
                    role = %s,
                    permissions = %s::jsonb,
                    password_hash = %s,
                    is_active = TRUE,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
                ''',
                (email, username, full_name, role, permissions, password_hash, user_id),
            )
            print(f'Updated existing user #{user_id}: {email} ({role})')
        else:
            cur.execute(
                '''
                INSERT INTO users (email, username, password_hash, full_name, role, permissions, is_active, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                RETURNING id
                ''',
                (email, username, password_hash, full_name, role, permissions),
            )
            user_id = cur.fetchone()[0]
            print(f'Created user #{user_id}: {email} ({role})')


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Create or update a field crew user for the USIS CRM beta.')
    parser.add_argument('--email', required=True, help='User email address')
    parser.add_argument('--full-name', required=True, help='Display name')
    parser.add_argument('--password', required=True, help='Initial password')
    parser.add_argument('--username', help='Optional username; derived from email if omitted')
    parser.add_argument('--role', default='field_crew', choices=['field_crew', 'field_technician', 'project_manager', 'standard'], help='Role to assign')
    parser.add_argument('--tabs', nargs='*', default=DEFAULT_LIMITED_TABS, help='Allowed tab keys for the user')
    parser.add_argument('--db-name', help='Override database name')
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    email = args.email.strip().lower()
    username = normalize_username(args.username or email.split('@', 1)[0])
    full_name = args.full_name.strip()
    password = args.password
    tabs = [tab.strip() for tab in args.tabs if tab.strip()]

    if not email or '@' not in email:
        raise SystemExit('A valid --email is required.')
    if not username:
        raise SystemExit('A valid username could not be generated.')
    if not full_name:
        raise SystemExit('A non-empty --full-name is required.')
    if len(password) < 12:
        raise SystemExit('Password must be at least 12 characters.')

    conn = None
    try:
        if args.db_name:
            os.environ['DB_NAME'] = args.db_name

        conn = connect_db()
        ensure_users_table(conn)
        create_or_update_user(
            conn,
            email=email,
            username=username,
            full_name=full_name,
            password=password,
            role=args.role,
            tabs=tabs,
        )
        conn.commit()
        print('Field crew user setup complete.')
        print(f'Limited tabs: {", ".join(tabs)}')
        return 0
    except Exception as exc:
        if conn:
            conn.rollback()
        print(f'Error: {exc}')
        return 1
    finally:
        if conn:
            conn.close()


if __name__ == '__main__':
    raise SystemExit(main())
