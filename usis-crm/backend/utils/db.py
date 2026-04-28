import os

import psycopg2


DB_CONFIG = {
    'dbname': os.getenv('DB_NAME', 'CRM'),
    'user': os.getenv('DB_USER', 'postgres'),
    'password': os.getenv('DB_PASSWORD', 'Cosette1!2'),
    'host': os.getenv('DB_HOST', 'localhost'),
    'port': os.getenv('DB_PORT', '5432'),
}


def get_db_connection():
    return psycopg2.connect(**DB_CONFIG)
