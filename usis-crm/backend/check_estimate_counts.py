import sys
sys.path.insert(0, '.')
from utils.db import get_db_connection

conn = get_db_connection()
cur = conn.cursor()

queries = [
    ("estimates_stage_total", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates'"),
    ("estimates_stage_not_archived", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates' AND is_archived=false"),
    ("will_submit_not_archived", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates' AND is_archived=false AND UPPER(COALESCE(submission_state,''))='WILL_SUBMIT'"),
    ("submitted_not_archived", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates' AND is_archived=false AND UPPER(COALESCE(submission_state,''))='SUBMITTED'"),
    ("accepted_outcome_not_archived", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates' AND is_archived=false AND UPPER(COALESCE(outcome_state,''))='ACCEPTED'"),
    ("accepted_submission_not_archived", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates' AND is_archived=false AND UPPER(COALESCE(submission_state,''))='ACCEPTED'"),
    ("accepted_either_not_archived", "SELECT COUNT(*) FROM projects WHERE project_stage='estimates' AND is_archived=false AND (UPPER(COALESCE(outcome_state,''))='ACCEPTED' OR UPPER(COALESCE(submission_state,''))='ACCEPTED')"),
]

for label, query in queries:
    cur.execute(query)
    print(label, cur.fetchone()[0])

print("\nstatus_distribution_not_archived_estimates")
cur.execute(
    """
    SELECT COALESCE(status, 'NULL') AS status_label, COUNT(*)
    FROM projects
    WHERE project_stage='estimates' AND is_archived=false
    GROUP BY COALESCE(status, 'NULL')
    ORDER BY COUNT(*) DESC, status_label ASC
    """
)
for status_label, count in cur.fetchall():
    print(status_label, count)

print("\naccepted_estimates_distinct_vs_rows")
cur.execute(
        """
        SELECT
            COUNT(*) AS row_count,
            COUNT(DISTINCT bc_id) AS distinct_bc_id_count
        FROM projects
        WHERE project_stage='estimates'
            AND is_archived=false
            AND UPPER(COALESCE(outcome_state,''))='ACCEPTED'
        """
)
row_count, distinct_bc_id_count = cur.fetchone()
print("accepted_rows", row_count)
print("accepted_distinct_bc_id", distinct_bc_id_count)

print("\nestimates_not_archived_by_source")
cur.execute(
    """
    SELECT COALESCE(source, 'NULL') AS source_label, COUNT(*)
    FROM projects
    WHERE project_stage='estimates' AND is_archived=false
    GROUP BY COALESCE(source, 'NULL')
    ORDER BY COUNT(*) DESC, source_label ASC
    """
)
for source_label, count in cur.fetchall():
    print(source_label, count)

cur.close()
conn.close()
