#!/bin/bash

# Procore Sync API - Example Curl Commands
# ===========================================
# This script demonstrates all major API endpoints

BASE_URL="http://localhost:8000"
PROJECT_ID=123456  # Replace with your project ID

echo "=========================================="
echo "Procore Sync API - Example Commands"
echo "=========================================="
echo ""

# 1. Health Check
echo "1. HEALTH CHECK"
echo "GET $BASE_URL/api/health"
curl -s "$BASE_URL/api/health" | jq .
echo ""

# 2. API Info
echo "2. API INFO"
echo "GET $BASE_URL/api/info"
curl -s "$BASE_URL/api/info" | jq .
echo ""

# 3. Get Authorization URL
echo "3. OAUTH AUTHORIZATION"
echo "GET $BASE_URL/api/auth/authorize"
AUTH_RESPONSE=$(curl -s "$BASE_URL/api/auth/authorize")
echo "$AUTH_RESPONSE" | jq .
AUTH_URL=$(echo "$AUTH_RESPONSE" | jq -r '.authorization_url')
echo "👉 Visit this URL to authorize:"
echo "$AUTH_URL"
echo ""
echo "⏸️  After authorizing, press ENTER to continue..."
read

# 4. Trigger Sync - All Tools
echo ""
echo "4. TRIGGER FULL SYNC"
echo "POST $BASE_URL/api/sync/procore"
SYNC_RESPONSE=$(curl -s -X POST "$BASE_URL/api/sync/procore" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": $PROJECT_ID,
    \"tools\": [\"drawings\", \"specifications\", \"rfis\", \"submittals\"],
    \"force\": false
  }")
echo "$SYNC_RESPONSE" | jq .
SYNC_ID=$(echo "$SYNC_RESPONSE" | jq -r '.sync_id')
echo "SYNC_ID=$SYNC_ID"
echo ""

# 5. Check Sync Job Status
echo "5. SYNC JOB STATUS (Monitor Progress)"
echo "GET $BASE_URL/api/sync/jobs/$SYNC_ID"
echo ""
for i in {1..6}; do
  echo "Check $i (${i}0 seconds)..."
  curl -s "$BASE_URL/api/sync/jobs/$SYNC_ID" | jq '{status: .status, started_at: .started_at}'
  
  STATUS=$(curl -s "$BASE_URL/api/sync/jobs/$SYNC_ID" | jq -r '.status')
  if [ "$STATUS" = "completed" ] || [ "$STATUS" = "failed" ]; then
    echo "Sync $STATUS!"
    break
  fi
  
  sleep 10
done

echo ""

# 6. Get Detailed Results
echo "6. SYNC RESULTS (Full Details)"
echo "GET $BASE_URL/api/sync/jobs/$SYNC_ID"
curl -s "$BASE_URL/api/sync/jobs/$SYNC_ID" | jq .
echo ""

# 7. Project Sync Status
echo "7. PROJECT SYNC STATUS (All Tools)"
echo "GET $BASE_URL/api/sync/status?project_id=$PROJECT_ID"
curl -s "$BASE_URL/api/sync/status?project_id=$PROJECT_ID" | jq .
echo ""

# 8. Sync Just Drawings
echo "8. SYNC DRAWINGS ONLY"
echo "POST $BASE_URL/api/sync/procore (drawings only)"
curl -s -X POST "$BASE_URL/api/sync/procore" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": $PROJECT_ID,
    \"tools\": [\"drawings\"],
    \"force\": false
  }" | jq .
echo ""

# 9. Force Sync (Re-download Everything)
echo "9. FORCE SYNC (Re-download all files)"
echo "POST $BASE_URL/api/sync/procore (with force=true)"
curl -s -X POST "$BASE_URL/api/sync/procore" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": $PROJECT_ID,
    \"tools\": [\"rfis\", \"submittals\"],
    \"force\": true
  }" | jq .
echo ""

# 10. Incremental Sync (Since Last Week)
echo "10. INCREMENTAL SYNC (Last 7 days only)"
SINCE_DATE=$(date -u -d '7 days ago' +"%Y-%m-%dT%H:%M:%SZ")
echo "since=$SINCE_DATE"
curl -s -X POST "$BASE_URL/api/sync/procore" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": $PROJECT_ID,
    \"tools\": [\"drawings\", \"specifications\"],
    \"since\": \"$SINCE_DATE\",
    \"force\": false
  }" | jq .
echo ""

# 11. Client Credentials Auth (Service-to-Service)
echo "11. CLIENT CREDENTIALS TOKEN"
echo "POST $BASE_URL/api/auth/client-credentials"
curl -s -X POST "$BASE_URL/api/auth/client-credentials" \
  -H "Content-Type: application/json" | jq .
echo ""

echo "=========================================="
echo "All examples completed!"
echo "=========================================="
echo ""
echo "📁 Downloaded files location:"
echo "   ./downloads/"
echo ""
echo "📊 Database:"
echo "   ./procore_sync.db"
echo ""
echo "📖 Full API Documentation:"
echo "   http://localhost:8000/docs"
echo ""
