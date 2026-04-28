#!/usr/bin/env python3
"""
Load 74 sample construction projects into the CRM database
"""

import psycopg2
from dotenv import load_dotenv
import os
from datetime import datetime, timedelta
import random

# Load environment variables
load_dotenv('usis-crm/.env')

# Database configuration
DB_CONFIG = {
    "dbname": os.getenv('DB_NAME', 'CRM'),
    "user": os.getenv('DB_USER', 'postgres'),
    "password": os.getenv('DB_PASSWORD', 'Cosette1!2'),
    "host": os.getenv('DB_HOST', 'localhost'),
    "port": os.getenv('DB_PORT', '5432'),
}

# Sample data
trades = ['General Contractor', 'Electrical', 'Plumbing', 'HVAC', 'Roofing', 'Concrete', 'Structural Steel', 'Glass & Glazing']
sectors = ['Healthcare', 'Commercial', 'Industrial', 'Residential', 'Education', 'Hospitality', 'Technology', 'Government']
states = ['CA', 'OR', 'WA', 'NV', 'AZ', 'UT', 'CO', 'TX']
architects = ['Smith Architects', 'Modern Design Inc', 'Green Building Architects', 'Future Design Group', 'BuildRight Architects']
engineers = ['Johnson Engineering', 'Advanced Systems', 'Climate Control Eng', 'Structural Solutions', 'Tech Engineers']

sample_projects = [
    # Healthcare Projects
    ("PROJ-2025-001", "Westside Medical Center Renovation", "Westside Healthcare Group"),
    ("PROJ-2025-002", "Downtown Hospital Expansion", "Metro Medical Systems"),
    ("PROJ-2025-003", "Clinic Building Phase 1", "HealthCare Partners"),
    ("PROJ-2025-004", "Urgent Care Facility", "QuickCare Medical"),
    ("PROJ-2025-005", "Specialty Hospital Wing", "Advanced Medical Center"),
    
    # Commercial Projects
    ("PROJ-2025-006", "Downtown Office Complex - Phase 2", "Metro Development Corp"),
    ("PROJ-2025-007", "Tech Park Office Space", "Innovation Real Estate"),
    ("PROJ-2025-008", "Retail Center Renovation", "Urban Commercial"),
    ("PROJ-2025-009", "Corporate Headquarters", "Fortune 500 Corp"),
    ("PROJ-2025-010", "Mixed-Use Development", "Urban Living Inc"),
    
    # Industrial Projects
    ("PROJ-2025-011", "Manufacturing Plant Upgrade", "Industrial Solutions LLC"),
    ("PROJ-2025-012", "Warehouse Expansion", "LogisticsCo"),
    ("PROJ-2025-013", "Production Facility", "Factory Works"),
    ("PROJ-2025-014", "Distribution Center", "National Supply"),
    ("PROJ-2025-015", "Assembly Plant", "Auto Manufacturing"),
    
    # Education Projects
    ("PROJ-2025-016", "University Science Building", "State University"),
    ("PROJ-2025-017", "High School Renovation", "School District 101"),
    ("PROJ-2025-018", "College Library Expansion", "Community College"),
    ("PROJ-2025-019", "Research Facility", "Tech Institute"),
    ("PROJ-2025-020", "Student Housing Complex", "Education Real Estate"),
    
    # Technology Projects
    ("PROJ-2025-021", "Tech Campus HVAC Upgrade", "TechCorp Industries"),
    ("PROJ-2025-022", "Data Center Construction", "Cloud Systems Inc"),
    ("PROJ-2025-023", "Innovation Lab", "Tech Startup Hub"),
    ("PROJ-2025-024", "Fiber Network Installation", "TelecomNet"),
    ("PROJ-2025-025", "Server Room Upgrade", "Digital Solutions"),
    
    # Hospitality Projects
    ("PROJ-2025-026", "Resort Renovation", "Paradise Hotels"),
    ("PROJ-2025-027", "Convention Center", "Event Spaces Corp"),
    ("PROJ-2025-028", "Hotel Construction", "Travel Lodging"),
    ("PROJ-2025-029", "Restaurant Complex", "Dining Concepts"),
    ("PROJ-2025-030", "Casino Expansion", "Gaming Entertainment"),
    
    # Government Projects
    ("PROJ-2025-031", "City Hall Renovation", "Municipal Government"),
    ("PROJ-2025-032", "Fire Station Construction", "Public Safety Dept"),
    ("PROJ-2025-033", "Police Headquarters", "Law Enforcement"),
    ("PROJ-2025-034", "Public Library", "City Services"),
    ("PROJ-2025-035", "Community Center", "Parks & Recreation"),
    
    # More Healthcare
    ("PROJ-2025-036", "Dental Clinic", "SmileCare Dental"),
    ("PROJ-2025-037", "Physical Therapy Center", "Recovery Plus"),
    ("PROJ-2025-038", "Mental Health Facility", "Wellness Centers"),
    ("PROJ-2025-039", "Outpatient Surgery Center", "Surgical Care"),
    ("PROJ-2025-040", "Rehabilitation Center", "Health Recovery"),
    
    # More Commercial
    ("PROJ-2025-041", "Shopping Mall Expansion", "Retail Ventures"),
    ("PROJ-2025-042", "Office Tower", "City Center Development"),
    ("PROJ-2025-043", "Business Park", "Corporate Park LLC"),
    ("PROJ-2025-044", "Parking Garage", "Urban Parking"),
    ("PROJ-2025-045", "Commercial Kitchen", "Food Services"),
    
    # More Industrial
    ("PROJ-2025-046", "Chemical Processing Plant", "Chemical Industries"),
    ("PROJ-2025-047", "Food Processing Facility", "Food Corp"),
    ("PROJ-2025-048", "Textile Mill", "Textile Manufacturing"),
    ("PROJ-2025-049", "Pharmaceutical Plant", "Pharma Industries"),
    ("PROJ-2025-050", "Beverage Production", "Beverage Co"),
    
    # More Education
    ("PROJ-2025-051", "Elementary School", "School District 201"),
    ("PROJ-2025-052", "Middle School Expansion", "School District 202"),
    ("PROJ-2025-053", "Vocational Training Center", "Trade Institute"),
    ("PROJ-2025-054", "University Dorm", "Campus Housing"),
    ("PROJ-2025-055", "Cafeteria Renovation", "Food Services"),
    
    # More Technology
    ("PROJ-2025-056", "Software Office", "Tech Software Inc"),
    ("PROJ-2025-057", "AI Research Center", "AI Labs"),
    ("PROJ-2025-058", "Semiconductor Facility", "Chip Manufacturing"),
    ("PROJ-2025-059", "Network Operations Center", "Network Solutions"),
    ("PROJ-2025-060", "Cyber Security Hub", "Security Services"),
    
    # More Hospitality
    ("PROJ-2025-061", "Bed & Breakfast Inn", "Hospitality Group"),
    ("PROJ-2025-062", "Theme Park Expansion", "Entertainment Corp"),
    ("PROJ-2025-063", "Golf Course Clubhouse", "Golf Resorts"),
    ("PROJ-2025-064", "Spa & Wellness Center", "Wellness Group"),
    ("PROJ-2025-065", "Event Venue", "Event Services"),
    
    # More Government
    ("PROJ-2025-066", "County Courthouse", "County Government"),
    ("PROJ-2025-067", "DMV Building", "Motor Vehicles"),
    ("PROJ-2025-068", "Post Office", "Postal Service"),
    ("PROJ-2025-069", "Water Treatment Plant", "Utilities"),
    ("PROJ-2025-070", "Power Substation", "Energy Services"),
    
    # Final Projects
    ("PROJ-2025-071", "Art Gallery", "Cultural Center"),
    ("PROJ-2025-072", "Museum Addition", "History Museum"),
    ("PROJ-2025-073", "Theater Renovation", "Performing Arts"),
    ("PROJ-2025-074", "Stadium Expansion", "Sports Authority"),
]

try:
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()
    
    print("=" * 70)
    print("LOADING 74 SAMPLE PROJECTS INTO CRM DATABASE")
    print("=" * 70)
    
    # Insert projects
    for i, (proj_num, proj_name, client) in enumerate(sample_projects, 1):
        city = random.choice(['Portland', 'Seattle', 'San Jose', 'Denver', 'Phoenix', 'Las Vegas', 'Salt Lake City', 'Austin'])
        state = random.choice(states)
        trade = random.choice(trades)
        sector = random.choice(sectors)
        architect = random.choice(architects)
        engineer = random.choice(engineers)
        
        # Random due date between 3-12 months from now
        days_ahead = random.randint(90, 365)
        due_date = (datetime.now() + timedelta(days=days_ahead)).date()
        
        # Random estimated value between $500K - $5M
        estimated_value = random.randint(500000, 5000000)
        
        # Random win probability (70-100% for "active" projects)
        win_probability = random.randint(70, 100)
        
        cursor.execute("""
            INSERT INTO projects (
                project_number, project_name, client_name, location, location_city, location_state,
                trade, market_sector, architect, engineer, estimated_value, due_date,
                status, submission_state, outcome_state, win_probability, priority
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            proj_num, proj_name, client,
            f"{i*100} {trade} Avenue",
            city, state,
            trade, sector, architect, engineer,
            estimated_value, due_date,
            'active', 'active', 'won',
            win_probability, 'high' if win_probability > 85 else 'medium'
        ))
        
        if i % 10 == 0:
            print(f"  ✓ Loaded {i} projects...")
    
    conn.commit()
    
    # Verify
    cursor.execute("SELECT COUNT(*) FROM projects;")
    count = cursor.fetchone()[0]
    
    print(f"\n✅ Successfully loaded {count} projects into the CRM database!")
    print("\n" + "=" * 70)
    print("DATABASE SUMMARY")
    print("=" * 70)
    
    cursor.execute("""
        SELECT 
            COUNT(*) as total_projects,
            MIN(estimated_value) as min_value,
            MAX(estimated_value) as max_value,
            AVG(estimated_value)::DECIMAL(15,2) as avg_value,
            COUNT(DISTINCT market_sector) as sectors,
            COUNT(DISTINCT trade) as trades
        FROM projects;
    """)
    
    stats = cursor.fetchone()
    print(f"Total Projects: {stats[0]}")
    print(f"Min Project Value: ${stats[1]:,.2f}")
    print(f"Max Project Value: ${stats[2]:,.2f}")
    print(f"Average Project Value: ${stats[3]:,.2f}")
    print(f"Market Sectors: {stats[4]}")
    print(f"Trade Types: {stats[5]}")
    
    cursor.close()
    conn.close()

except Exception as e:
    print(f"❌ Error loading projects: {e}")
    import traceback
    traceback.print_exc()
