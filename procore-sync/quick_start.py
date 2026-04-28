"""
Quick Start Guide - Procore Sync Service
=========================================
Get up and running in 5 minutes.
"""

import asyncio
import httpx
from pathlib import Path


async def quick_start_demo():
    """
    Complete example of using the Procore Sync API.
    Run this after starting: python main.py
    """
    
    base_url = "http://localhost:8000"
    project_id = 123456  # Replace with your project ID
    
    async with httpx.AsyncClient(base_url=base_url) as client:
        
        # 1. Health Check
        print("1️⃣  HEALTH CHECK")
        health = await client.get("/api/health")
        print(f"   Status: {health.json()['status']}")
        print()
        
        # 2. Get Authorization URL
        print("2️⃣  OAUTH AUTHORIZATION")
        auth = await client.get("/api/auth/authorize")
        auth_url = auth.json()['authorization_url']
        print(f"   Visit: {auth_url}")
        print("   (Approve access in your browser)")
        print()
        
        input("   Press ENTER after authorizing...")
        print()
        
        # 3. Trigger Sync
        print("3️⃣  TRIGGER SYNC")
        sync_response = await client.post("/api/sync/procore", json={
            "project_id": project_id,
            "tools": ["drawings", "specifications", "rfis", "submittals"],
            "force": False
        })
        sync_data = sync_response.json()
        sync_id = sync_data['sync_id']
        print(f"   Sync ID: {sync_id}")
        print(f"   Status: {sync_data['status']}")
        print()
        
        # 4. Monitor Progress
        print("4️⃣  MONITORING PROGRESS")
        for i in range(6):
            await asyncio.sleep(2)
            
            job = await client.get(f"/api/sync/jobs/{sync_id}")
            job_data = job.json()
            status = job_data['status']
            
            print(f"   Check {i+1}: {status}")
            
            if status in ['completed', 'failed']:
                print()
                if status == 'completed':
                    results = job_data.get('results', {})
                    for tool, result in results.items():
                        processed = result.get('items_processed', 0)
                        failed = result.get('items_failed', 0)
                        print(f"   ✅ {tool}: {processed} processed, {failed} failed")
                break
        else:
            print("   (Sync still running...)")
        print()
        
        # 5. Check Project Status
        print("5️⃣  PROJECT SYNC STATUS")
        status = await client.get(f"/api/sync/status?project_id={project_id}")
        status_data = status.json()
        
        for sync in status_data['syncs']:
            tool = sync['tool']
            last = sync.get('last_sync')
            processed = sync.get('items_processed', 0)
            print(f"   {tool}: {processed} items, Last: {last}")
        print()
        
        # 6. List Downloaded Files
        print("6️⃣  DOWNLOADED FILES")
        downloads = Path("./downloads")
        if downloads.exists():
            for folder in downloads.iterdir():
                if folder.is_dir():
                    count = sum(1 for _ in folder.rglob('*') if _.is_file())
                    print(f"   {folder.name}: {count} files")
        print()
        
        print("✨ Demo Complete!")
        print(f"   View files in: ./downloads")
        print(f"   API Docs: http://localhost:8000/docs")


if __name__ == "__main__":
    print("Procore Sync - Quick Start Demo")
    print("=" * 40)
    print()
    
    try:
        asyncio.run(quick_start_demo())
    except KeyboardInterrupt:
        print("\nCancelled")
    except Exception as e:
        print(f"\n❌ Error: {e}")
        print("\nMake sure the server is running:")
        print("  python main.py")
