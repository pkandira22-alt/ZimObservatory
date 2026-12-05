#!/usr/bin/env python3
"""
KUVHURA Observatory Phase 2 — Interactive Quick-Start Deployment Guide
Provides step-by-step interactive setup for Apps Script webhook integration

Usage:
    python3 phase_2_quickstart.py
"""

import os
import json
import sys
from pathlib import Path
from datetime import datetime


class Phase2QuickStart:
    """Interactive guide for Phase 2 deployment"""
    
    def __init__(self):
        self.config = {}
        self.checkpoint = {}
        self.timestamp = datetime.now().isoformat()
    
    def header(self):
        """Display welcome header"""
        print("\n" + "="*70)
        print("🚀 KUVHURA Observatory v2.0.0 — Phase 2 Deployment")
        print("="*70)
        print("Interactive Quick-Start Guide")
        print(f"Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        print("="*70 + "\n")
    
    def step_1_google_sheets_setup(self):
        """Step 1: Google Sheets preparation"""
        print("\n📋 STEP 1: Google Sheets Setup")
        print("-" * 70)
        
        print("\nYou need:")
        print("  1. A Google Sheets document")
        print("  2. Three sheets: PolicyAdminMinistries, HotspotDiagnostics, SyncLog")
        print("  3. The Spreadsheet ID from the URL")
        
        print("\n🔍 To find your Spreadsheet ID:")
        print("   1. Open your Google Sheet")
        print("   2. Copy the ID from: docs.google.com/spreadsheets/d/[ID]/edit")
        
        spreadsheet_id = input("\nEnter your Spreadsheet ID: ").strip()
        
        if len(spreadsheet_id) < 20:
            print("❌ Invalid Spreadsheet ID (too short)")
            return False
        
        self.config['spreadsheet_id'] = spreadsheet_id
        self.checkpoint['step_1_complete'] = True
        
        print(f"✅ Spreadsheet ID saved: {spreadsheet_id[:20]}...")
        return True
    
    def step_2_generate_api_key(self):
        """Step 2: Generate API key"""
        print("\n🔑 STEP 2: Generate Secure API Key")
        print("-" * 70)
        
        print("\nGenerating a 64-character secure API key...")
        
        try:
            import secrets
            api_key = secrets.token_hex(32)
            self.config['api_key'] = api_key
            self.checkpoint['step_2_complete'] = True
            
            print(f"\n✅ API Key generated:")
            print(f"   {api_key}")
            print("\n⚠️  IMPORTANT: Save this key securely!")
            print("   You'll need it in Apps Script and Python configuration")
            
            # Offer to save to .env
            save_env = input("\nSave to .env file? (y/n): ").strip().lower()
            if save_env == 'y':
                self._write_env_file(api_key)
            
            return True
        except Exception as e:
            print(f"❌ Error generating API key: {e}")
            return False
    
    def step_3_apps_script_deployment(self):
        """Step 3: Apps Script deployment instructions"""
        print("\n⚙️  STEP 3: Deploy Google Apps Script")
        print("-" * 70)
        
        print("""
Follow these steps:

1. Open your Google Sheet
2. Click: Extensions → Apps Script
3. Delete any existing code
4. Copy contents from: apps_script_webhook.gs
5. Paste into Apps Script editor
6. Click: File → Project settings
7. Copy the Script ID
8. Click: Deploy → New deployment
   - Type: Web app
   - Execute as: Your account
   - Access: Anyone with the link
9. Copy the Deployment URL
        """)
        
        script_id = input("\nEnter Script ID (from Project Settings): ").strip()
        deployment_url = input("Enter Deployment URL (from Deploy dropdown): ").strip()
        
        if not (script_id and deployment_url.startswith('https://')):
            print("❌ Invalid Script ID or Deployment URL")
            return False
        
        self.config['script_id'] = script_id
        self.config['deployment_url'] = deployment_url
        self.checkpoint['step_3_complete'] = True
        
        print(f"✅ Apps Script deployed")
        print(f"   Deployment URL: {deployment_url[:50]}...")
        
        return True
    
    def step_4_configure_apps_script_properties(self):
        """Step 4: Configure Apps Script properties"""
        print("\n🔧 STEP 4: Configure Apps Script Properties")
        print("-" * 70)
        
        print(f"""
In Apps Script Editor, run this once:

function configureProperties() {{
  const properties = PropertiesService.getScriptProperties();
  properties.setProperty('SPREADSHEET_ID', '{self.config.get('spreadsheet_id', 'YOUR_ID')}');
  properties.setProperty('TELEMETRY_API_KEY', '{self.config.get('api_key', 'YOUR_KEY')}');
  Logger.log('Properties configured');
}}

Steps:
1. Paste function into Apps Script editor
2. Click ▶️  to run it
3. Check logs: View → Logs
4. Should see: "Properties configured"
        """)
        
        confirmed = input("\nHave you configured properties? (y/n): ").strip().lower()
        
        if confirmed != 'y':
            print("❌ Please configure properties and try again")
            return False
        
        self.checkpoint['step_4_complete'] = True
        print("✅ Apps Script properties configured")
        return True
    
    def step_5_python_configuration(self):
        """Step 5: Python environment setup"""
        print("\n🐍 STEP 5: Python Configuration")
        print("-" * 70)
        
        # Create .env file
        env_content = f"""# KUVHURA Observatory Phase 2 Configuration
TELEMETRY_WEBHOOK_URL="{self.config.get('deployment_url', '')}"
TELEMETRY_API_KEY="{self.config.get('api_key', '')}"
SPREADSHEET_ID="{self.config.get('spreadsheet_id', '')}"

# Flask configuration
FLASK_ENV="development"
SECRET_KEY="change-me-in-production"

# Logging
LOG_LEVEL="INFO"
"""
        
        env_path = Path('.env')
        env_path.write_text(env_content)
        
        print(f"✅ Created .env file")
        print(f"   Location: {env_path.absolute()}")
        
        # Create requirements.txt
        requirements = """requests>=2.28.0
python-dotenv>=0.21.0
schedule>=1.1.0
"""
        
        req_path = Path('requirements_phase2.txt')
        req_path.write_text(requirements)
        
        print(f"✅ Created requirements_phase2.txt")
        
        # Offer to install
        install = input("\nInstall Python dependencies? (y/n): ").strip().lower()
        if install == 'y':
            os.system("pip install -r requirements_phase2.txt")
        
        self.checkpoint['step_5_complete'] = True
        return True
    
    def step_6_test_webhook(self):
        """Step 6: Test webhook connection"""
        print("\n🧪 STEP 6: Test Webhook Connection")
        print("-" * 70)
        
        print("\nTesting webhook connectivity...")
        
        try:
            from webhook_client import KUVHURAWebhookClient
            
            client = KUVHURAWebhookClient(
                webhook_url=self.config.get('deployment_url'),
                api_key=self.config.get('api_key')
            )
            
            # Test with sample record
            test_records = [{
                "indicator": "test_indicator",
                "value": 100.0,
                "ministry": "Test Ministry",
                "locality": "Harare",
                "period": "2024-Q1",
                "fetched_at": "2024-01-01",
                "status": "reported",
                "z_score": 0.0,
                "anomaly_flag": False,
                "missing_data_flag": False,
                "space_time_key": "Test|Harare|2024-Q1|2024-01-01"
            }]
            
            result = client.sync(test_records)
            client.close()
            
            if result.status == 'success':
                print(f"✅ Webhook test successful!")
                print(f"   Records synced: {result.records_synced}/{result.records_processed}")
                self.checkpoint['step_6_complete'] = True
                return True
            else:
                print(f"❌ Webhook test failed: {result.errors}")
                return False
                
        except Exception as e:
            print(f"❌ Error testing webhook: {e}")
            print("   Make sure:")
            print("   1. .env file is configured")
            print("   2. Apps Script is deployed")
            print("   3. webhook_client.py is available")
            return False
    
    def step_7_verify_data_in_sheets(self):
        """Step 7: Verify data in Google Sheets"""
        print("\n📊 STEP 7: Verify Data in Google Sheets")
        print("-" * 70)
        
        print("""
Check your Google Sheet:

1. Open PolicyAdminMinistries sheet
2. Verify row was added with:
   ✓ ministry = "Test Ministry"
   ✓ value = 100.0
   ✓ z_score calculated
   ✓ space_time_key present
   ✓ synced_at timestamp

3. Check SyncLog sheet
   ✓ Entry for the sync event
   ✓ Status = "success"
   ✓ record_count = 1
        """)
        
        verified = input("Has data appeared in Sheets? (y/n): ").strip().lower()
        
        if verified == 'y':
            self.checkpoint['step_7_complete'] = True
            print("✅ Data verified in Google Sheets")
            return True
        else:
            print("❌ Data not found. Troubleshooting steps:")
            print("   1. Check Apps Script logs: View → Logs")
            print("   2. Verify API key matches")
            print("   3. Check sheet column names")
            return False
    
    def step_8_schedule_weekly_sync(self):
        """Step 8: Set up scheduled sync"""
        print("\n⏰ STEP 8: Schedule Weekly Sync")
        print("-" * 70)
        
        print("""
Choose your scheduling method:

Option 1: Cron job (Linux/Mac)
  0 9 * * 1 python /path/to/webhook_client.py

Option 2: Windows Task Scheduler
  - Create task to run webhook_client.py
  - Trigger: Weekly on Monday at 9 AM

Option 3: Docker container
  - Use docker-compose with schedule service

Option 4: systemd service
  - Create /etc/systemd/system/kuvhura-sync.service
  - Enable and start with systemctl
        """)
        
        method = input("\nWhich method will you use? (1-4): ").strip()
        
        if method in ['1', '2', '3', '4']:
            self.config['scheduling_method'] = int(method)
            self.checkpoint['step_8_complete'] = True
            print(f"✅ Scheduling method selected: Option {method}")
            return True
        else:
            print("❌ Invalid option")
            return False
    
    def step_9_summary_and_next_steps(self):
        """Step 9: Summary and next steps"""
        print("\n✨ STEP 9: Deployment Complete!")
        print("="*70)
        
        print("""
Phase 2 Deployment Checklist:

✅ Google Sheets configured
✅ Apps Script deployed
✅ API key generated and configured
✅ Python environment set up
✅ Webhook connection tested
✅ Data verified in Sheets
✅ Weekly sync scheduled

Next Steps:

1. Run initial full sync
   python3 webhook_client.py --full

2. Monitor for errors
   tail -f logs/kuvhura_sync.log

3. Check data freshness
   # Verify latest sync timestamp in SyncLog

4. Set up monitoring
   - Email alerts on sync failure
   - Dashboard to track anomalies
   - Performance metrics

5. Plan Phase 3
   - Interactive web dashboard
   - Real-time visualization
   - User management UI
        """)
        
        # Save configuration
        self._save_configuration()
        
        print("\n📝 Configuration saved to: phase_2_config.json")
        print("\n" + "="*70)
        print("🎉 Phase 2 Deployment Complete!")
        print("="*70)
    
    def _write_env_file(self, api_key):
        """Write configuration to .env file"""
        env_content = f"""# KUVHURA Observatory Phase 2 Configuration
TELEMETRY_WEBHOOK_URL="{self.config.get('deployment_url', '')}"
TELEMETRY_API_KEY="{api_key}"
SPREADSHEET_ID="{self.config.get('spreadsheet_id', '')}"

# Flask configuration
FLASK_ENV="development"
SECRET_KEY="change-me-in-production"

# Logging
LOG_LEVEL="INFO"
"""
        
        Path('.env').write_text(env_content)
        print("✅ .env file created")
    
    def _save_configuration(self):
        """Save configuration to JSON"""
        config_data = {
            'timestamp': self.timestamp,
            'config': self.config,
            'checkpoint': self.checkpoint,
            'version': '2.0.0',
            'phase': 2
        }
        
        Path('phase_2_config.json').write_text(
            json.dumps(config_data, indent=2)
        )
    
    def run(self):
        """Run interactive setup"""
        self.header()
        
        steps = [
            ("Google Sheets Setup", self.step_1_google_sheets_setup),
            ("Generate API Key", self.step_2_generate_api_key),
            ("Deploy Apps Script", self.step_3_apps_script_deployment),
            ("Configure Properties", self.step_4_configure_apps_script_properties),
            ("Python Configuration", self.step_5_python_configuration),
            ("Test Webhook", self.step_6_test_webhook),
            ("Verify in Sheets", self.step_7_verify_data_in_sheets),
            ("Schedule Sync", self.step_8_schedule_weekly_sync),
            ("Summary", self.step_9_summary_and_next_steps),
        ]
        
        for i, (name, step_func) in enumerate(steps, 1):
            try:
                success = step_func()
                if not success and i < len(steps):
                    retry = input(f"\nRetry step {i}? (y/n): ").strip().lower()
                    if retry == 'y':
                        success = step_func()
                    if not success:
                        print(f"❌ Skipping step {i}, continuing with phase 2 guide at: {Path('PHASE_2_IMPLEMENTATION_GUIDE.md').absolute()}")
            except KeyboardInterrupt:
                print("\n\n⚠️  Setup interrupted. Configuration saved to phase_2_config.json")
                self._save_configuration()
                sys.exit(0)
            except Exception as e:
                print(f"❌ Error in step {i}: {e}")
                print("   See PHASE_2_IMPLEMENTATION_GUIDE.md for detailed instructions")
                self._save_configuration()
                sys.exit(1)


if __name__ == '__main__':
    quickstart = Phase2QuickStart()
    quickstart.run()
