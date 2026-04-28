-- Create CRM Database Schema
-- This script sets up the basic tables needed for the CRM system

-- Create projects table
CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    project_number VARCHAR(50) UNIQUE,
    project_name VARCHAR(255) NOT NULL,
    client_name VARCHAR(255),
    location VARCHAR(255),
    location_city VARCHAR(100),
    location_state VARCHAR(50),
    trade VARCHAR(100),
    market_sector VARCHAR(100),
    architect VARCHAR(255),
    engineer VARCHAR(255),
    estimated_value DECIMAL(15, 2),
    due_date DATE,
    status VARCHAR(50) DEFAULT 'active',
    submission_state VARCHAR(50),
    outcome_state VARCHAR(50),
    win_probability INTEGER DEFAULT 0,
    priority VARCHAR(20) DEFAULT 'medium',
    assigned_estimator VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create estimates table
CREATE TABLE IF NOT EXISTS estimates (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id),
    project_number VARCHAR(50),
    project_name VARCHAR(255),
    client_name VARCHAR(255),
    estimated_value DECIMAL(15, 2),
    due_date DATE,
    submission_state VARCHAR(50),
    outcome_state VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create leads table
CREATE TABLE IF NOT EXISTS leads (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id),
    project_number VARCHAR(50),
    project_name VARCHAR(255),
    client_name VARCHAR(255),
    location VARCHAR(255),
    location_city VARCHAR(100),
    location_state VARCHAR(50),
    estimated_value DECIMAL(15, 2),
    due_date DATE,
    status VARCHAR(50),
    submission_state VARCHAR(50),
    trade VARCHAR(100),
    market_sector VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create communications table
CREATE TABLE IF NOT EXISTS communications (
    id SERIAL PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id),
    subject VARCHAR(255),
    message TEXT,
    sender VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_client ON projects(client_name);
CREATE INDEX IF NOT EXISTS idx_estimates_project ON estimates(project_id);
CREATE INDEX IF NOT EXISTS idx_leads_project ON leads(project_id);
