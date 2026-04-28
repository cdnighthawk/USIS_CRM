#!/bin/bash
# Multi-Platform Construction Sync - Example Commands
# Demonstrates how to use the API

# Colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

API_URL="http://localhost:8000"

echo -e "${BLUE}=== Multi-Platform Construction Sync API Examples ===${NC}\n"

# ==============================================================================
# 1. HEALTH CHECK
# ==============================================================================
echo -e "${BLUE}1. Health Check${NC}"
echo "GET $API_URL/api/health"
curl -s "$API_URL/api/health" | jq .
echo ""

# ==============================================================================
# 2. CREATE PROCORE PROJECT
# ==============================================================================
echo -e "${BLUE}2. Create Procore Project${NC}"
PROCORE_PROJECT=$(curl -s -X POST "$API_URL/api/projects" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Downtown Tower",
    "platform": "procore",
    "external_project_id": "12345",
    "company_id": "98765",
    "client_id": "demo_client_id",
    "client_secret": "demo_client_secret",
    "enabled_tools": ["drawings", "rfis", "submittals"]
  }')

PROCORE_ID=$(echo "$PROCORE_PROJECT" | jq -r '.id')
echo -e "${GREEN}Created Procore project: $PROCORE_ID${NC}"
echo "$PROCORE_PROJECT" | jq .
echo ""

# ==============================================================================
# 3. CREATE ACC PROJECT
# ==============================================================================
echo -e "${BLUE}3. Create Autodesk ACC Project${NC}"
ACC_PROJECT=$(curl -s -X POST "$API_URL/api/projects" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Modern Residential",
    "platform": "acc",
    "external_project_id": "urn:adsk:acc:hub:12345",
    "account_id": "acc_account",
    "hub_id": "acc_hub",
    "client_id": "autodesk_client",
    "client_secret": "autodesk_secret",
    "enabled_tools": ["drawings", "rfis"]
  }')

ACC_ID=$(echo "$ACC_PROJECT" | jq -r '.id')
echo -e "${GREEN}Created ACC project: $ACC_ID${NC}"
echo "$ACC_PROJECT" | jq .
echo ""

# ==============================================================================
# 4. CREATE HAMMERTECH PROJECT
# ==============================================================================
echo -e "${BLUE}4. Create HammerTech Project${NC}"
HT_PROJECT=$(curl -s -X POST "$API_URL/api/projects" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Safety First Project",
    "platform": "hammertech",
    "external_project_id": "proj-uuid-12345",
    "account_id": "acc-uuid",
    "api_key": "demo_api_key_12345",
    "enabled_tools": ["safety", "meetings"]
  }')

HT_ID=$(echo "$HT_PROJECT" | jq -r '.id')
echo -e "${GREEN}Created HammerTech project: $HT_ID${NC}"
echo "$HT_PROJECT" | jq .
echo ""

# ==============================================================================
# 5. LIST ALL PROJECTS
# ==============================================================================
echo -e "${BLUE}5. List All Projects${NC}"
curl -s "$API_URL/api/projects" | jq .
echo ""

# ==============================================================================
# 6. GET SPECIFIC PROJECT
# ==============================================================================
echo -e "${BLUE}6. Get Specific Project (Procore)${NC}"
curl -s "$API_URL/api/projects/$PROCORE_ID" | jq .
echo ""

# ==============================================================================
# 7. TRIGGER SYNC (PROCORE)
# ==============================================================================
echo -e "${BLUE}7. Trigger Sync - Procore Drawings${NC}"
SYNC_RESPONSE=$(curl -s -X POST "$API_URL/api/sync" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": \"$PROCORE_ID\",
    \"tools\": [\"drawings\"],
    \"force\": false
  }")

SYNC_ID=$(echo "$SYNC_RESPONSE" | jq -r '.sync_id')
echo -e "${GREEN}Started sync: $SYNC_ID${NC}"
echo "$SYNC_RESPONSE" | jq .
echo ""

# ==============================================================================
# 8. CHECK SYNC STATUS
# ==============================================================================
echo -e "${BLUE}8. Check Sync Status${NC}"
echo "Polling sync status..."
for i in {1..3}; do
  sleep 2
  echo "Poll #$i:"
  curl -s "$API_URL/api/sync/$SYNC_ID" | jq '.status'
done
echo "Full status:"
curl -s "$API_URL/api/sync/$SYNC_ID" | jq .
echo ""

# ==============================================================================
# 9. TRIGGER MULTI-TOOL SYNC (ACC)
# ==============================================================================
echo -e "${BLUE}9. Trigger Multi-Tool Sync - ACC${NC}"
ACC_SYNC=$(curl -s -X POST "$API_URL/api/sync" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": \"$ACC_ID\",
    \"tools\": [\"drawings\", \"rfis\"],
    \"force\": false
  }")

ACC_SYNC_ID=$(echo "$ACC_SYNC" | jq -r '.sync_id')
echo -e "${GREEN}Started ACC sync: $ACC_SYNC_ID${NC}"
echo "$ACC_SYNC" | jq .
echo ""

# ==============================================================================
# 10. GET PROJECT SYNC HISTORY
# ==============================================================================
echo -e "${BLUE}10. Get Project Sync History${NC}"
curl -s "$API_URL/api/projects/$PROCORE_ID/sync-status?limit=10" | jq .
echo ""

# ==============================================================================
# 11. UPDATE PROJECT ENABLED TOOLS
# ==============================================================================
echo -e "${BLUE}11. Update Project Tools (Add Safety to Procore)${NC}"
curl -s -X PUT "$API_URL/api/projects/$PROCORE_ID" \
  -H "Content-Type: application/json" \
  -d '{"enabled_tools": ["drawings", "rfis", "submittals", "safety"]}' | jq .
echo ""

# ==============================================================================
# 12. DISABLE PROJECT
# ==============================================================================
echo -e "${BLUE}12. Disable Project${NC}"
curl -s -X PUT "$API_URL/api/projects/$ACC_ID" \
  -H "Content-Type: application/json" \
  -d '{"enabled": false}' | jq .
echo ""

# ==============================================================================
# 13. RE-ENABLE PROJECT
# ==============================================================================
echo -e "${BLUE}13. Re-enable Project${NC}"
curl -s -X PUT "$API_URL/api/projects/$ACC_ID" \
  -H "Content-Type: application/json" \
  -d '{"enabled": true}' | jq .
echo ""

# ==============================================================================
# 14. FORCE SYNC (IGNORE LAST_SYNC_AT)
# ==============================================================================
echo -e "${BLUE}14. Force Sync (Full Re-download)${NC}"
FORCE_SYNC=$(curl -s -X POST "$API_URL/api/sync" \
  -H "Content-Type: application/json" \
  -d "{
    \"project_id\": \"$PROCORE_ID\",
    \"tools\": [\"drawings\"],
    \"force\": true
  }")

echo "$FORCE_SYNC" | jq .
echo ""

# ==============================================================================
# 15. DELETE PROJECT
# ==============================================================================
echo -e "${BLUE}15. Delete Project${NC}"
echo "Deleting Autodesk project: $ACC_ID"
curl -s -X DELETE "$API_URL/api/projects/$ACC_ID" | jq .
echo ""

# ==============================================================================
# 16. VERIFY PROJECT DELETED
# ==============================================================================
echo -e "${BLUE}16. Verify Project Deleted${NC}"
curl -s "$API_URL/api/projects" | jq ".[] | select(.id == \"$ACC_ID\")" 
echo "(Should be empty)"
echo ""

# ==============================================================================
# 17. API INFO
# ==============================================================================
echo -e "${BLUE}17. API Info${NC}"
curl -s "$API_URL/api/info" | jq .
echo ""

# ==============================================================================
# 18. FILTER PROJECTS BY PLATFORM
# ==============================================================================
echo -e "${BLUE}18. List Procore Projects Only${NC}"
curl -s "$API_URL/api/projects?platform=procore" | jq .
echo ""

# ==============================================================================
# SUMMARY
# ==============================================================================
echo -e "${BLUE}=== Summary ===${NC}"
echo "✓ Created 3 projects (Procore, ACC, HammerTech)"
echo "✓ Triggered syncs"
echo "✓ Checked status"
echo "✓ Updated projects"
echo "✓ Deleted project"
echo ""
echo -e "${GREEN}Examples complete! Check the output above for results.${NC}"
echo ""
echo "For more details, visit: http://localhost:8000/docs"
