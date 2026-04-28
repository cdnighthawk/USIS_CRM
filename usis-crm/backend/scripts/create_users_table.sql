-- Create users table for authentication
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    role VARCHAR(50) DEFAULT 'user',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index on email for faster lookups
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Create default admin user (password: AdminPassword123!)
-- Email: admin@usis-crm.com
INSERT INTO users (email, password_hash, full_name, role, is_active)
VALUES (
    'admin@usis-crm.com',
    'scrypt:32768:8:1$h3xKzQ7Y9mP2vL5$ff8b6d5c1a2e9f3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6',
    'Administrator',
    'admin',
    true
) ON CONFLICT DO NOTHING;
