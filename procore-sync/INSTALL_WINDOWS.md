# Installation Guide for Windows

## Prerequisites

1. **Python 3.10+**
   - Download from https://www.python.org/downloads/
   - Add to PATH during installation
   - Verify: `python --version`

2. **Git** (optional, for version control)
   - Download from https://git-scm.com/

## Step-by-Step Installation

### 1. Create Virtual Environment

Open PowerShell or Command Prompt in the project folder:

```powershell
python -m venv venv
```

### 2. Activate Virtual Environment

```powershell
# PowerShell
venv\Scripts\Activate.ps1

# Or Command Prompt
venv\Scripts\activate.bat
```

If you see `(venv)` in your terminal, it worked!

### 3. Install Dependencies

```powershell
pip install -r requirements.txt
```

This may take a minute. After completion, verify:

```powershell
pip list
```

You should see packages like `fastapi`, `uvicorn`, `sqlalchemy`, etc.

### 4. Configure Environment

Copy the example environment file:

```powershell
copy .env.example .env
```

Edit `.env` with your Procore credentials:

```powershell
notepad .env
```

Add your values:
```
PROCORE_CLIENT_ID=your_id
PROCORE_CLIENT_SECRET=your_secret
PROCORE_COMPANY_ID=123456
```

### 5. Start the Server

```powershell
python main.py
```

You should see:
```
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
```

### 6. Verify It Works

Open a new PowerShell window:

```powershell
curl http://localhost:8000/api/health
```

Should return:
```json
{"status":"healthy","timestamp":"2024-01-15T..."}
```

## Next Steps

1. Visit http://localhost:8000/docs for interactive API docs
2. Run the quick start: `python quick_start.py`
3. Check README.md for full documentation

## Troubleshooting

### "python: command not found"
- Python not in PATH
- Reinstall Python and check "Add Python to PATH"

### "No module named app"
- Make sure you're in the project root directory
- Verify venv is activated (should see `(venv)` in prompt)

### "Port 8000 already in use"
- Use different port: `python main.py --port 8001`
- Or kill existing process: `netstat -ano | findstr 8000`
