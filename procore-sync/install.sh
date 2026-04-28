#!/bin/bash

# Procore Sync Service - Installation Script
# ============================================
# Automated setup for development and production

set -e  # Exit on error

echo "🚀 Procore Sync Service - Installation"
echo "======================================"
echo ""

# Detect OS
if [[ "$OSTYPE" == "msys" || "$OSTYPE" == "cygwin" ]]; then
    IS_WINDOWS=true
    PYTHON_CMD="python"
    VENV_CMD="venv\Scripts\activate"
else
    IS_WINDOWS=false
    PYTHON_CMD="python3"
    VENV_CMD="source venv/bin/activate"
fi

# 1. Check Python
echo "1️⃣  Checking Python..."
if ! command -v $PYTHON_CMD &> /dev/null; then
    echo "❌ Python not found. Please install Python 3.10+"
    exit 1
fi
PYTHON_VERSION=$($PYTHON_CMD --version)
echo "   ✅ $PYTHON_VERSION"
echo ""

# 2. Create Virtual Environment
echo "2️⃣  Creating Virtual Environment..."
if [ -d "venv" ]; then
    echo "   (venv already exists)"
else
    $PYTHON_CMD -m venv venv
    echo "   ✅ Created"
fi
echo ""

# 3. Activate Virtual Environment
echo "3️⃣  Activating Virtual Environment..."
if [ "$IS_WINDOWS" = true ]; then
    source venv/Scripts/activate
else
    source venv/bin/activate
fi
echo "   ✅ Activated"
echo ""

# 4. Upgrade pip
echo "4️⃣  Upgrading pip..."
pip install --upgrade pip setuptools wheel > /dev/null 2>&1
echo "   ✅ Upgraded"
echo ""

# 5. Install Dependencies
echo "5️⃣  Installing Dependencies..."
echo "   (This may take a minute...)"
pip install -r requirements.txt > /dev/null 2>&1
echo "   ✅ Installed"
echo ""

# 6. Setup Environment File
echo "6️⃣  Setting up .env file..."
if [ -f ".env" ]; then
    echo "   (.env already exists, skipping)"
else
    cp .env.example .env
    echo "   ✅ Created .env"
    echo ""
    echo "   ⚠️  IMPORTANT: Edit .env with your Procore credentials:"
    echo "      nano .env"
    echo ""
fi
echo ""

# 7. Initialize Database
echo "7️⃣  Initializing Database..."
$PYTHON_CMD -c "from app.db import init_db; init_db(); print('   ✅ Database initialized')"
echo ""

# 8. Summary
echo "======================================"
echo "✨ Installation Complete!"
echo "======================================"
echo ""
echo "📝 Next Steps:"
echo "1. Edit .env with your Procore credentials:"
echo "   nano .env"
echo ""
echo "2. Start the server:"
if [ "$IS_WINDOWS" = true ]; then
    echo "   venv\\Scripts\\activate"
else
    echo "   source venv/bin/activate"
fi
echo "   python main.py"
echo ""
echo "3. Visit in your browser:"
echo "   http://localhost:8000"
echo ""
echo "4. View API documentation:"
echo "   http://localhost:8000/docs"
echo ""
echo "5. Run the quick start demo:"
echo "   python quick_start.py"
echo ""
