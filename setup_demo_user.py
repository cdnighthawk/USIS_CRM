import psycopg2
from werkzeug.security import generate_password_hash

try:
    conn = psycopg2.connect(
        host='localhost',
        database='CRM',
        user='postgres',
        password='Cosette1!2'
    )
    cur = conn.cursor()
    
    # Check if users table exists
    cur.execute("SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'users')")
    table_exists = cur.fetchone()[0]
    print(f'Users table exists: {table_exists}')
    
    if not table_exists:
        print('Creating users table...')
        cur.execute('''
            CREATE TABLE users (
                id SERIAL PRIMARY KEY,
                email VARCHAR(255) UNIQUE NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                full_name VARCHAR(255),
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        ''')
        conn.commit()
        print('Users table created')
    
    # Check if demo user exists
    cur.execute('SELECT id FROM users WHERE email = %s', ('charles@gousis.com',))
    user_exists = cur.fetchone()
    print(f'Demo user exists: {user_exists is not None}')
    
    if not user_exists:
        print('Creating demo user...')
        hashed = generate_password_hash('USISAdmin2024!')
        cur.execute(
            'INSERT INTO users (email, password_hash, full_name) VALUES (%s, %s, %s)',
            ('charles@gousis.com', hashed, 'Charles Admin')
        )
        conn.commit()
        print('Demo user created successfully')
    
    cur.close()
    conn.close()
    print('Database setup complete')
    
except Exception as e:
    print(f'Error: {e}')
    import traceback
    traceback.print_exc()
