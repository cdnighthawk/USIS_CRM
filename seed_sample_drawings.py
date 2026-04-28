import os
from pathlib import Path
from datetime import datetime
import psycopg2

DB = {
    'host': os.getenv('DB_HOST', 'localhost'),
    'port': int(os.getenv('DB_PORT', '5432')),
    'dbname': os.getenv('DB_NAME', 'CRM'),
    'user': os.getenv('DB_USER', 'postgres'),
    'password': os.getenv('DB_PASSWORD', 'Cosette1!2'),
}

project_id = 97
storage_root = Path('d:/CRM-New/usis-crm/backend/storage/drawings') / str(project_id)
storage_root.mkdir(parents=True, exist_ok=True)

# Minimal valid-ish PDF bytes for testing viewer/download flow
pdf_bytes = b"""%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 18 Tf 30 120 Td (Sample Drawing) Tj ET\nendstream\nendobj\n5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\nxref\n0 6\n0000000000 65535 f \n0000000010 00000 n \n0000000062 00000 n \n0000000119 00000 n \n0000000245 00000 n \n0000000340 00000 n \ntrailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n420\n%%EOF\n"""

rows = [
    ("A101", "Floor Plan - Level 1", "Architecture", "Current Set"),
    ("A201", "Reflected Ceiling Plan", "Architecture", "Current Set"),
    ("S101", "Structural Foundation Plan", "Structural", "Current Set"),
]

conn = psycopg2.connect(**DB)
cur = conn.cursor()

for sheet, title, discipline, drawing_set in rows:
    file_name = f"{sheet}_{datetime.utcnow().strftime('%Y%m%d%H%M%S%f')}.pdf"
    file_path = storage_root / file_name
    file_path.write_bytes(pdf_bytes)

    cur.execute(
        """
        INSERT INTO drawings (
            project_id, sheet_number, title, revision, discipline,
            drawing_set, file_path, status, date_authorized, date_received, uploaded_at
        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, CURRENT_DATE, CURRENT_DATE, NOW())
        ON CONFLICT (project_id, sheet_number) DO UPDATE
        SET title = EXCLUDED.title,
            revision = EXCLUDED.revision,
            discipline = EXCLUDED.discipline,
            drawing_set = EXCLUDED.drawing_set,
            file_path = EXCLUDED.file_path,
            status = EXCLUDED.status,
            uploaded_at = NOW(),
            date_received = CURRENT_DATE
        """,
        (project_id, sheet, title, '0', discipline, drawing_set, str(file_path), 'Published'),
    )

conn.commit()
cur.execute("SELECT project_id, COUNT(*) FROM drawings WHERE project_id = %s GROUP BY project_id", (project_id,))
print("seeded", cur.fetchone())
cur.close()
conn.close()
print("Done")
