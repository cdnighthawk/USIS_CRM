import sys
sys.path.insert(0, '.')
from bc_polling_service import BCPollingService

service = BCPollingService()

print("Testing BC API pagination...")
print()

# Call the fetch directly
opportunities = service.fetch_bc_opportunities()

if opportunities:
    print(f"✅ Fetched {len(opportunities)} opportunities")
    print(f"Last fetch pages: {service.last_fetch_pages}")
    print(f"Last fetch truncated: {service.last_fetch_truncated}")
    
    # Count by submission state
    states = {}
    for opp in opportunities:
        state = opp.get('submissionState', 'UNKNOWN')
        states[state] = states.get(state, 0) + 1
    
    print(f"\nOpportunities by submission state:")
    for state, count in sorted(states.items(), key=lambda x: x[1], reverse=True):
        print(f'  {state}: {count}')
else:
    print(f"❌ Failed to fetch opportunities")
    print(f"Error: {service.last_fetch_error}")
