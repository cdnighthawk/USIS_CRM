"""
Sample QB Data Loader for DIR eCPR Testing
Loads sample payroll data into the CRM database for prototype demonstration.
"""

import sys
from datetime import date, timedelta
from decimal import Decimal


def load_sample_payroll_data(db_conn, contractor_id=1, project_id=1):
    """
    Load sample payroll data into database for testing.
    
    Args:
        db_conn: Database connection (psycopg2)
        contractor_id: Contractor ID to associate (default 1)
        project_id: Project ID to associate (default 1)
    
    Returns:
        Submission ID of created sample submission
    """
    cursor = db_conn.cursor()
    
    try:
        # Create sample contractor if not exists
        cursor.execute("""
            INSERT INTO dir_contractors 
            (company_name, fein, pwcr_number, license_type, license_num, 
             street, city, state, zip_code, insurance_num, email)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (fein) DO NOTHING
            RETURNING contractor_id
        """, (
            "Happy Contractor",
            "123456789",
            "NA",
            "CSLB",
            "1234567",
            "999 Carrier Rd",
            "Oakland",
            "CA",
            "94612",
            "WC123456",
            "john@broadway.com"
        ))
        result = cursor.fetchone()
        if result:
            contractor_id = result[0]
        
        db_conn.commit()
        
        # Create sample project if not exists
        cursor.execute("""
            INSERT INTO dir_projects 
            (dlse_project_id, contract_agency, awarding_body_id, project_num, contract_id)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (dlse_project_id) DO NOTHING
            RETURNING project_id
        """, (
            "98765",
            "City of Oakland",
            "1234",
            "2024-001",
            "ABC-123"
        ))
        result = cursor.fetchone()
        if result:
            project_id = result[0]
        
        db_conn.commit()
        
        # Create sample employees
        employees = [
            ("John Smith", "123456789", "100 Main St", "Oakland", "CA", "94612", 1),
            ("Maria Garcia", "234567890", "200 Oak Ave", "San Francisco", "CA", "94102", 2),
            ("Robert Johnson", "345678901", "300 Pine Blvd", "Los Angeles", "CA", "90001", 0),
        ]
        
        employee_ids = []
        for name, ssn, street, city, state, zip_code, exemptions in employees:
            # Encrypt SSN (for now, just store as-is; in production use proper encryption)
            cursor.execute("""
                INSERT INTO dir_employees 
                (contractor_id, full_name, ssn_encrypted, ssn_last_four, 
                 address_street, address_city, address_state, address_zip, 
                 default_work_classification, default_withholding_exemptions)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (contractor_id, ssn_last_four) DO UPDATE
                SET full_name = EXCLUDED.full_name
                RETURNING employee_id
            """, (
                contractor_id, name, ssn, ssn[-4:],
                street, city, state, zip_code,
                "Laborer", exemptions
            ))
            result = cursor.fetchone()
            if result:
                employee_ids.append((result[0], name, ssn))
        
        db_conn.commit()
        
        # Create sample payroll submission
        week_ending = (date.today() - timedelta(days=date.today().weekday() + 2)).replace(day=1) + timedelta(days=6)
        
        cursor.execute("""
            INSERT INTO dir_payroll_submissions
            (contractor_id, project_id, week_ending, statement_of_np, employee_count)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING submission_id
        """, (
            contractor_id, project_id, week_ending, False, len(employee_ids)
        ))
        
        result = cursor.fetchone()
        if not result:
            raise Exception("Failed to create submission")
        
        submission_id = result[0]
        db_conn.commit()
        
        # Create sample payroll records
        payroll_data = [
            (employee_ids[0][0], employee_ids[0][1], employee_ids[0][2],
             "Laborer", 1,
             8.0, 8.0, 8.0, 8.0, 8.0, 0.0, 0.0,  # daily straight
             0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,  # daily overtime
             0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,  # daily doubletime
             45.50, 68.25, 91.00,  # rates
             1820.00, 1820.00,  # gross
             182.00, 139.00, 91.00, 27.30, 0.0, 50.00, 200.00,  # deductions
             1130.70, "1001"  # net, check
            ),
            (employee_ids[1][0], employee_ids[1][1], employee_ids[1][2],
             "Carpenter", 2,
             8.0, 8.0, 8.0, 8.0, 8.0, 0.0, 0.0,
             0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
             0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
             52.00, 78.00, 104.00,
             2080.00, 2080.00,
             208.00, 159.12, 104.00, 31.20, 0.0, 60.00, 240.00,
             1277.68, "1002"
            ),
            (employee_ids[2][0], employee_ids[2][1], employee_ids[2][2],
             "Equipment Operator", 0,
             4.0, 4.0, 4.0, 4.0, 4.0, 0.0, 0.0,
             0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
             0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
             48.00, 72.00, 96.00,
             960.00, 960.00,
             96.00, 73.44, 48.00, 14.40, 0.0, 40.00, 120.00,
             568.16, "1003"
            ),
        ]
        
        for emp_id, emp_name, emp_ssn, work_class, exemptions, \
            d1s, d2s, d3s, d4s, d5s, d6s, d7s, \
            d1o, d2o, d3o, d4o, d5o, d6o, d7o, \
            d1dt, d2dt, d3dt, d4dt, d5dt, d6dt, d7dt, \
            rate_s, rate_ot, rate_dt, \
            gross_this, gross_all, \
            fed, fica, state, sdi, sui, other, fringe, \
            net, check in payroll_data:
            
            cursor.execute("""
                INSERT INTO dir_payroll_records
                (submission_id, employee_id, work_classification, withholding_exemptions,
                 day1_straight, day2_straight, day3_straight, day4_straight, day5_straight, day6_straight, day7_straight,
                 day1_overtime, day2_overtime, day3_overtime, day4_overtime, day5_overtime, day6_overtime, day7_overtime,
                 day1_doubletime, day2_doubletime, day3_doubletime, day4_doubletime, day5_doubletime, day6_doubletime, day7_doubletime,
                 total_straight_hours, total_overtime_hours, total_doubletime_hours,
                 hourly_rate_straight, hourly_rate_overtime, hourly_rate_doubletime,
                 gross_this_project, gross_all_work,
                 fed_tax, fica, state_tax, sdi, sui, other_deductions, fringe_contributions,
                 net_wage_paid_week, check_num)
                VALUES (%s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s,
                        %s, %s,
                        %s, %s, %s, %s, %s, %s, %s,
                        %s, %s)
            """, (
                submission_id, emp_id, work_class, exemptions,
                d1s, d2s, d3s, d4s, d5s, d6s, d7s,
                d1o, d2o, d3o, d4o, d5o, d6o, d7o,
                d1dt, d2dt, d3dt, d4dt, d5dt, d6dt, d7dt,
                d1s + d2s + d3s + d4s + d5s + d6s + d7s,
                d1o + d2o + d3o + d4o + d5o + d6o + d7o,
                d1dt + d2dt + d3dt + d4dt + d5dt + d6dt + d7dt,
                rate_s, rate_ot, rate_dt,
                gross_this, gross_all,
                fed, fica, state, sdi, sui, other, fringe,
                net, check
            ))
        
        db_conn.commit()
        
        print(f"✓ Sample data loaded successfully")
        print(f"  Contractor ID: {contractor_id}")
        print(f"  Project ID: {project_id}")
        print(f"  Submission ID: {submission_id}")
        print(f"  Week Ending: {week_ending}")
        print(f"  Employees loaded: {len(employee_ids)}")
        
        return submission_id
    
    except Exception as e:
        db_conn.rollback()
        print(f"✗ Failed to load sample data: {e}")
        raise
    finally:
        cursor.close()


if __name__ == '__main__':
    print("DIR eCPR Sample Data Loader")
    print("Usage: python -m dir_ecpr.sample_loader <db_connection_string>")
