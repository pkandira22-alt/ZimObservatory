# 🚀 KUVHURA Observatory — Deployment Guide

**Version:** 2.0  
**Status:** ✅ **Ready for Production**  
**Date:** December 5, 2024  
**Environment:** Python 3.8+ | Google Apps Script | Google Sheets API

---

## 📋 Table of Contents

1. [Quick Start](#quick-start)
2. [Pre-Deployment Checklist](#pre-deployment-checklist)
3. [Deployment Steps](#deployment-steps)
4. [Configuration](#configuration)
5. [Verification](#verification)
6. [Troubleshooting](#troubleshooting)
7. [Rollback Procedures](#rollback-procedures)
8. [Support](#support)

---

## 🏃 Quick Start

### **For Development Environment:**

```bash
# 1. Clone repository
git clone https://github.com/pkandira22-alt/ZimObservatory.git
cd ZimObservatory

# 2. Create virtual environment
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Run diagnostics test
python3 kuvhura_theme_config.py

# 5. Deploy locally
python3 -m flask run --host=0.0.0.0 --port=5000
```

### **For Production Environment:**

```bash
# 1. Pull latest stable release
git checkout v2.0.0

# 2. Set environment variables
export FLASK_ENV=production
export GOOGLE_SHEETS_API_KEY='<your-api-key>'
export TELEMETRY_WEBHOOK_URL='<your-webhook-url>'

# 3. Deploy with production server
gunicorn -w 4 -b 0.0.0.0:8000 app:app
```

---

## ✅ Pre-Deployment Checklist

### **System Requirements**

- [ ] Python 3.8 or higher installed
- [ ] pip and virtualenv available
- [ ] Git installed and configured
- [ ] Google Sheets API credentials obtained
- [ ] Google Apps Script project created
- [ ] 2GB+ disk space available
- [ ] Network access to GitHub and Google APIs

### **Code Quality**

- [x] All tests passing
- [x] Theme configuration validated
- [x] Spatio-temporal diagnostics verified
- [x] Documentation complete
- [x] No uncommitted changes
- [x] All changes pushed to main

### **Security**

- [x] No hardcoded credentials in code
- [x] No sensitive data in commits
- [x] API keys externalized as environment variables
- [x] CORS configured for security
- [x] Rate limiting implemented

### **Dependencies**

- [x] All requirements.txt entries verified
- [x] No deprecated packages
- [x] No unresolved conflicts
- [x] Version pinning consistent

### **Documentation**

- [x] README.md complete and current
- [x] API documentation generated
- [x] Deployment guide provided (this file)
- [x] Architecture diagrams included
- [x] User guide available

---

## 🔧 Deployment Steps

### **Phase 1: Infrastructure Setup**

#### **1.1 Provision Environment**

```bash
# Create deployment directory
mkdir -p /opt/kuvhura-observatory
cd /opt/kuvhura-observatory

# Initialize with git
git clone https://github.com/pkandira22-alt/ZimObservatory.git .

# Set proper permissions
chmod 755 /opt/kuvhura-observatory
chown -R kuvhura:kuvhura /opt/kuvhura-observatory
```

#### **1.2 Install Python Dependencies**

```bash
# Create virtual environment
python3 -m venv /opt/kuvhura-observatory/venv

# Activate and upgrade pip
source /opt/kuvhura-observatory/venv/bin/activate
pip install --upgrade pip setuptools wheel

# Install application dependencies
pip install -r requirements.txt

# Install production server
pip install gunicorn uvicorn
```

#### **1.3 Configure Environment**

Create `/opt/kuvhura-observatory/.env`:

```bash
# Flask Configuration
FLASK_ENV=production
SECRET_KEY='<generate-with: python -c "import secrets; print(secrets.token_hex(32))">'

# Database Configuration
DATABASE_URL='sqlite:///kuvhura.db'

# Google Sheets API
GOOGLE_SHEETS_API_KEY='<your-google-api-key>'
GOOGLE_SHEETS_SPREADSHEET_ID='<your-spreadsheet-id>'

# Telemetry Configuration
TELEMETRY_WEBHOOK_URL='https://script.google.com/macros/d/<SCRIPT_ID>/userweb/do'
TELEMETRY_API_KEY='<your-telemetry-api-key>'

# Logging
LOG_LEVEL=INFO
LOG_FILE=/var/log/kuvhura/app.log

# Theme Configuration
THEME_PATH='public/theme/kuvhura_crest_theme.json'
THEME_REBUILD_ON_STARTUP=false

# Security
CORS_ORIGINS='https://docs.google.com,https://sheets.google.com'
RATE_LIMIT_ENABLED=true
RATE_LIMIT_REQUESTS_PER_MINUTE=60
```

### **Phase 2: Application Deployment**

#### **2.1 Initialize Database**

```bash
cd /opt/kuvhura-observatory

# Run migrations
flask db upgrade

# Seed with initial data (optional)
python scripts/seed_data.py
```

#### **2.2 Build & Test**

```bash
# Run unit tests
pytest tests/ -v --cov

# Run integration tests
pytest tests/integration/ -v

# Verify theme configuration
python kuvhura_theme_config.py

# Test diagnostics engine
python -c "from kuvhura_theme_config import build_spatiotemporal_diagnostics; \
           records = [{'indicator': 'test', 'value': 100, 'ministry': 'Test', \
                      'locality': 'Test', 'period': '2024-Q1', \
                      'fetched_at': '2024-01-15', 'status': 'reported'}]; \
           diags = build_spatiotemporal_diagnostics(records); \
           print('✅ Diagnostics engine operational')"
```

#### **2.3 Deploy Application Server**

```bash
# Create systemd service: /etc/systemd/system/kuvhura-observatory.service
[Unit]
Description=KUVHURA Observatory
After=network.target

[Service]
Type=notify
User=kuvhura
WorkingDirectory=/opt/kuvhura-observatory
Environment="PATH=/opt/kuvhura-observatory/venv/bin"
EnvironmentFile=/opt/kuvhura-observatory/.env
ExecStart=/opt/kuvhura-observatory/venv/bin/gunicorn \
    --workers 4 \
    --worker-class sync \
    --bind 0.0.0.0:8000 \
    --timeout 120 \
    --access-logfile /var/log/kuvhura/access.log \
    --error-logfile /var/log/kuvhura/error.log \
    app:app

Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target

# Enable and start service
sudo systemctl daemon-reload
sudo systemctl enable kuvhura-observatory
sudo systemctl start kuvhura-observatory
```

#### **2.4 Configure Reverse Proxy (Nginx)**

Create `/etc/nginx/sites-available/kuvhura-observatory`:

```nginx
upstream kuvhura_observatory {
    server 127.0.0.1:8000;
}

server {
    listen 80;
    server_name observatory.kuvhura.example.com;
    
    # Redirect to HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name observatory.kuvhura.example.com;
    
    # SSL certificates (use Let's Encrypt)
    ssl_certificate /etc/letsencrypt/live/observatory.kuvhura.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/observatory.kuvhura.example.com/privkey.pem;
    
    # Security headers
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    
    # Proxy configuration
    location / {
        proxy_pass http://kuvhura_observatory;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/kuvhura-observatory \
           /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

### **Phase 3: Google Sheets Integration**

#### **3.1 Deploy Apps Script**

1. Open Google Sheets: `PolicyAdminMinistries`
2. Navigate to Extensions → Apps Script
3. Copy content from [kuvhura_sheets_theme.gs](kuvhura_sheets_theme.gs)
4. Add Google Sheets API scopes to `appsscript.json`:

```json
{
  "oauthScopes": [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/script.external_request"
  ]
}
```

5. Deploy as web app:
   - Execute as: (your account)
   - Access: Anyone with the link
   - Copy deployment URL for webhook configuration

#### **3.2 Configure Webhook**

Update `.env` with Apps Script deployment URL:

```bash
TELEMETRY_WEBHOOK_URL='https://script.google.com/macros/d/<DEPLOYMENT_ID>/userweb/do'
```

#### **3.3 Test Integration**

```bash
# Trigger test sync from Python
python scripts/test_webhook.py

# Verify PolicyAdminMinistries sheet updated
# Check HotspotDiagnostics for charts and heatmaps
```

### **Phase 4: Monitoring & Automation**

#### **4.1 Set Up Logging**

```bash
# Create log directory
mkdir -p /var/log/kuvhura
chown kuvhura:kuvhura /var/log/kuvhura

# Configure log rotation: /etc/logrotate.d/kuvhura
/var/log/kuvhura/*.log {
    daily
    rotate 14
    compress
    delaycompress
    notifempty
    create 0640 kuvhura kuvhura
    sharedscripts
    postrotate
        systemctl reload kuvhura-observatory > /dev/null 2>&1 || true
    endscript
}
```

#### **4.2 Enable Scheduled Syncs**

Configure cron job for automated telemetry collection:

```bash
# Edit crontab: crontab -e
0 9 * * 1 /opt/kuvhura-observatory/venv/bin/python /opt/kuvhura-observatory/scripts/collect_telemetry.py
0 14 * * 3 /opt/kuvhura-observatory/venv/bin/python /opt/kuvhura-observatory/scripts/sync_to_sheets.py
0 18 * * * /opt/kuvhura-observatory/venv/bin/python /opt/kuvhura-observatory/scripts/generate_diagnostics.py
```

#### **4.3 Set Up Health Checks**

```bash
# Create health check script: scripts/health_check.sh
#!/bin/bash
ENDPOINT="https://observatory.kuvhura.example.com/health"
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" "$ENDPOINT")

if [ "$RESPONSE" != "200" ]; then
    systemctl restart kuvhura-observatory
    # Send alert
    echo "KUVHURA Observatory service restarted" | mail -s "Alert" admin@example.com
fi
```

Add to crontab:
```bash
*/5 * * * * /opt/kuvhura-observatory/scripts/health_check.sh
```

---

## ⚙️ Configuration

### **Environment Variables**

| Variable | Purpose | Example |
|----------|---------|---------|
| `FLASK_ENV` | Deployment environment | `production` |
| `SECRET_KEY` | Flask session encryption | `<32-char-hex-string>` |
| `GOOGLE_SHEETS_API_KEY` | Google API authentication | `AIza...` |
| `TELEMETRY_WEBHOOK_URL` | Apps Script webhook endpoint | `https://script.google.com/...` |
| `LOG_LEVEL` | Logging verbosity | `INFO`, `DEBUG`, `WARNING` |
| `CORS_ORIGINS` | Allowed CORS origins | `https://docs.google.com` |
| `RATE_LIMIT_ENABLED` | Enable rate limiting | `true` |

### **Theme Configuration**

The theme is automatically built on first run from `kuvhura_theme_config.py` and persisted to:

```
public/theme/kuvhura_crest_theme.json
```

To rebuild theme:

```bash
python kuvhura_theme_config.py
```

### **Database Schema**

Initial schema created by migrations:

```sql
-- Telemetry Records
CREATE TABLE telemetry_records (
    id INTEGER PRIMARY KEY,
    indicator TEXT NOT NULL,
    value REAL,
    ministry TEXT,
    locality TEXT,
    period TEXT,
    fetched_at TIMESTAMP,
    status TEXT,
    z_score REAL,
    anomaly_flag BOOLEAN,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Diagnostic Results
CREATE TABLE diagnostics_results (
    id INTEGER PRIMARY KEY,
    record_id INTEGER,
    space_time_key TEXT,
    anomaly_count INTEGER,
    missing_data_count INTEGER,
    generated_at TIMESTAMP,
    FOREIGN KEY (record_id) REFERENCES telemetry_records(id)
);
```

---

## ✔️ Verification

### **Post-Deployment Checks**

```bash
# 1. Service Status
systemctl status kuvhura-observatory

# 2. API Endpoint
curl -s https://observatory.kuvhura.example.com/api/health | jq .

# 3. Theme Configuration
curl -s https://observatory.kuvhura.example.com/api/theme | jq .metadata

# 4. Database Connection
python -c "from app import db; db.engine.execute('SELECT 1')"

# 5. Google Sheets Sync
curl -X POST https://observatory.kuvhura.example.com/api/sync/trigger \
  -H "Authorization: Bearer <API_KEY>" \
  -d '{"ministry": "Justice"}'

# 6. Diagnostics Engine
python kuvhura_theme_config.py

# 7. Logs
tail -f /var/log/kuvhura/app.log

# 8. Monitoring
watch -n 5 'curl -s https://observatory.kuvhura.example.com/api/health'
```

### **Performance Baseline**

```bash
# Request latency benchmark
ab -n 1000 -c 10 https://observatory.kuvhura.example.com/api/health

# Expected: < 100ms median response time
# Expected: 99th percentile < 500ms
```

---

## 🔧 Troubleshooting

### **Service Not Starting**

```bash
# Check logs
journalctl -u kuvhura-observatory -n 50

# Check environment
env | grep FLASK
env | grep GOOGLE

# Test locally
python app.py
```

### **Google Sheets Sync Failures**

```bash
# Verify API credentials
python -c "from google.auth import default; \
           creds, _ = default(); \
           print(f'✅ Credentials valid: {creds}')"

# Check webhook URL
curl -v https://script.google.com/macros/d/<ID>/userweb/do

# Review Apps Script logs in Google Cloud Console
```

### **High Memory Usage**

```bash
# Check memory consumption
ps aux | grep gunicorn

# Reduce worker count in systemd service
# Change --workers 4 to --workers 2

# Restart service
systemctl restart kuvhura-observatory
```

### **Database Locked**

```bash
# Check active connections
sqlite3 kuvhura.db ".tables"
sqlite3 kuvhura.db "PRAGMA database_list"

# If corrupted, restore backup
cp kuvhura.db.backup kuvhura.db
```

---

## 🔄 Rollback Procedures

### **Quick Rollback (Last Git Commit)**

```bash
# Identify previous version
git log --oneline | head -5

# Revert to previous commit
git revert HEAD
git push origin main

# Restart service
systemctl restart kuvhura-observatory
```

### **Full Rollback to Previous Release**

```bash
# List available releases
git tag

# Checkout previous release
git checkout v1.9.0

# Redeploy
systemctl restart kuvhura-observatory
```

### **Database Rollback**

```bash
# Restore from backup
cp /backups/kuvhura.db.2024-12-04 kuvhura.db

# Verify integrity
sqlite3 kuvhura.db "PRAGMA integrity_check"

# Restart service
systemctl restart kuvhura-observatory
```

---

## 📞 Support

### **Documentation**

- 📖 [Implementation Guide](IMPLEMENTATION_COMPLETE.md)
- 🎯 [Architecture Overview](README.md)
- 🐍 [Python API Reference](docs/api.md)
- 📊 [Google Sheets Integration](kuvhura_sheets_theme.gs)

### **Monitoring & Alerts**

- 🔔 Set up monitoring via UptimeRobot or similar
- 📧 Configure email alerts for failures
- 📊 Dashboard: https://observatory.kuvhura.example.com/dashboard
- 🔍 Logs: `/var/log/kuvhura/app.log`

### **Contact**

For issues or questions:

1. Check [Troubleshooting](#troubleshooting) section
2. Review logs: `journalctl -u kuvhura-observatory`
3. GitHub Issues: https://github.com/pkandira22-alt/ZimObservatory/issues
4. Email: admin@kuvhura.example.com

---

## ✅ Deployment Checklist

- [ ] Environment provisioned
- [ ] Python dependencies installed
- [ ] Environment variables configured
- [ ] Database initialized
- [ ] Tests passing
- [ ] Application server running
- [ ] Reverse proxy configured
- [ ] SSL certificates installed
- [ ] Google Sheets integration complete
- [ ] Webhook configured and tested
- [ ] Logging enabled
- [ ] Monitoring configured
- [ ] Backups in place
- [ ] Documentation reviewed
- [ ] Team trained on procedures

---

**Version:** 2.0  
**Last Updated:** December 5, 2024  
**Status:** ✅ **Production Ready**

