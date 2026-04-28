# USIS CRM Beta

Crew beta ready – PWA + offlineSync.

This repository contains the USIS Construction CRM for finish-work subcontractors handling drywall, paint, flooring, ceilings, trim, punch lists, schedules, timesheets, vendor coordination, and AI-assisted reviews.

## What this beta includes

- React + TypeScript + Material UI frontend
- Flask backend with project, schedule, punch list, change order, report, and vendor portal flows
- Offline-first field tools for timesheets, punch capture, and queued sync
- AI review support with local Llama 4 Scout preferred
- Render.com deployment blueprint for beta testing
- In-app feedback collection for crew and admins

## Project structure

- usis-crm/backend — Flask API
- usis-crm/frontend — React app
- render.yaml — Render blueprint
- Procfile — process start command
- create_field_crew_user.py — helper script for field crew accounts

## Local setup

### 1) Prerequisites

- Python 3.11+
- Node.js 18+ or 20+
- PostgreSQL

### 2) Backend setup

1. Copy the environment file:
   - copy .env.example to .env
2. Set your database and secrets.
3. Install backend dependencies:
   - cd usis-crm/backend
   - pip install -r requirements.txt
4. Start the backend:
   - python app.py

### 3) Frontend setup

1. Install frontend dependencies:
   - cd usis-crm/frontend
   - npm install
2. Start the frontend:
   - npm run dev

### 4) Local beta URLs

- Frontend: http://localhost:3000
- Backend API: http://localhost:5000

## Beta deployment on Render

Use render.yaml at the repository root for one-click deploy.

### Deploy steps

1. Push this repo to GitHub.
2. Create a new Render Blueprint from the repo.
3. Confirm the Postgres database is created.
4. Set the secret environment variables Render prompts for.
5. Deploy the web service and static frontend site.

### Runtime notes

- Backend service: Flask + Gunicorn
- Frontend: static Render site built from the React app
- Database: Render Postgres
- Celery variables are included for future worker use
- Local AI and Grok keys stay separate so provider switching remains safe

## How the crew tests the beta

### 1) Install the PWA

On a phone or tablet:

- Open the frontend in Chrome or Edge
- Use Add to Home Screen / Install App
- Launch it from the home screen icon

### 2) Timesheet offline

- Open Field Dashboard or Timesheet
- Turn off internet
- Enter hours and notes
- Confirm the entry is saved locally
- Reconnect and sync the queue

### 3) Photo to AI Punch

- Open a project punch workflow
- Add photos and notes
- Run the local AI review when available
- Confirm items can be queued offline and synced later

### 4) Schedule

- Open a project
- Go to the Schedule tab
- Generate from AI reviews
- Review tasks, delays, and manual edits
- Check the dashboard Schedule Overview widget

### 5) Vendor Portal

- Open the vendor portal
- Review assigned items, RFIs, punch actions, or quote submissions
- Confirm mobile behavior on smaller screens

## Field crew user setup

Create a limited field crew account with the helper script:

- python create_field_crew_user.py --email crew@example.com --full-name "Temecula Crew" --password "ChangeMe123!"

The script creates or updates a user with the field_crew role and a limited tab set.

## Feedback

Use the Send feedback button in the activity feed widget to log beta issues.

When sending feedback, include:
- page name or project name
- what happened
- what you expected
- whether you were online or offline
- screenshots if possible

## Notes for admins

- xAI / Grok remains untouched
- Local Llama 4 Scout is preferred for AI review generation
- Offline status messages change based on the environment
- The app is designed to be mobile-first for field crews in Temecula

## Support files

- render.yaml — deployment blueprint
- Procfile — production start command
- .env.example — environment template
- create_field_crew_user.py — user provisioning helper
