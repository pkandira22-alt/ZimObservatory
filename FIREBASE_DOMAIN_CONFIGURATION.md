# Firebase Domain Configuration Guide

**Last Updated:** December 6, 2024  
**Firebase Project:** burnished-nucleus-wsmzh

## Overview

This guide explains how to configure Firebase Authentication authorized domains for the ZimObservatory application. By default, Firebase only allows Google sign-in from the AI Studio preview URL (`https://zimobservatory.ai.studio`). To use Firebase Authentication on custom domains, you must add them to the authorized domains list.

---

## ⚠️ Current Status

**Active Authorized Domain:**
- `https://zimobservatory.ai.studio` (AI Studio preview)

**Additional Domains to Add:**
- Production deployment domain (e.g., `zimobservatory.onrender.com`, custom domain, etc.)
- Staging/development domains
- Local development (if needed: `localhost:3000`)

---

## 🔧 Setup Instructions

### **Step 1: Access Firebase Console**

1. Navigate to [Firebase Console](https://console.firebase.google.com)
2. Select your project: **burnished-nucleus-wsmzh**
3. Go to **Authentication** (left sidebar)

### **Step 2: Add Authorized Domains**

1. Click on **Settings** (gear icon)
2. Select the **Authentication** tab
3. Scroll to **Authorized domains**
4. Click **Add domain**
5. Enter your domain (examples):
   - `zimobservatory.onrender.com` (production on Render)
   - `yourcompany.gov.zw` (custom domain)
   - `localhost:3000` (local development, if needed)
6. Click **Save**

### **Step 3: Verify Domain Configuration**

After adding domains, verify by:

```bash
# Test from your domain
curl -H "Origin: https://your-domain.com" \
  "https://burnished-nucleus-wsmzh.firebaseapp.com/..."
```

---

## 📋 Troubleshooting

### Error: `auth/unauthorized-domain`

**Cause:** Your domain is not in the Firebase authorized domains list.

**Solution:**
1. Add your domain to Firebase Console (see Step 2 above)
2. Clear browser cache: Press `Ctrl+Shift+Delete` (or `Cmd+Shift+Delete` on Mac)
3. Wait 5-10 minutes for Firebase to propagate changes
4. Reload the application and try signing in again

### Error: `auth/operation-not-supported-in-this-environment`

**Cause:** Trying to authenticate from an unauthorized origin.

**Solution:**
1. Check the browser console (F12 → Console tab)
2. Verify the exact domain/URL being used
3. Add that URL to the authorized domains list
4. Ensure you're using HTTPS (Firebase requires secure connections)

### Local Development Issues

If testing locally with `localhost:3000`:
1. Add `localhost:3000` to authorized domains (temporary only)
2. Use `http://` for local development (Firebase allows this for `localhost`)
3. For production, always use HTTPS

---

## 🌍 Production Deployment Checklist

Before deploying to production:

- [ ] Verify production domain is added to authorized domains
- [ ] Test Google sign-in on staging domain first
- [ ] Clear browser cache and test incognito window
- [ ] Confirm HTTPS is enabled (required for Firebase)
- [ ] Check Firebase console logs for auth errors
- [ ] Document the production domain in this file (update table above)

---

## 🔐 Security Considerations

1. **HTTPS Required:** Firebase Authentication only works over HTTPS
2. **Domain Validation:** Firebase automatically validates domain ownership
3. **Disable Unnecessary Domains:** Remove localhost or staging domains from production
4. **Monitor Sign-in Activity:** Use Firebase Console → Logs to monitor authentication

---

## 📚 Related Configuration Files

- **Firebase Config:** [`firebase-applet-config.json`](/workspaces/ZimObservatory/firebase-applet-config.json)
- **Auth Middleware:** [`src/middleware/auth.ts`](/workspaces/ZimObservatory/src/middleware/auth.ts)
- **Firebase Client:** [`src/lib/firebase.ts`](/workspaces/ZimObservatory/src/lib/firebase.ts)
- **Environment Variables:** [`.env.example`](/workspaces/ZimObservatory/.env.example)

---

## 🚀 Automated Domain Configuration Script

To add authorized domains programmatically (requires Firebase Admin SDK):

```javascript
// This would require Firebase Admin credentials and the Admin SDK
// See firebase-admin-setup.js for implementation details

const admin = require('firebase-admin');

async function addAuthorizedDomain(domain) {
  try {
    // Note: Firebase Auth doesn't expose domain management via REST API
    // Manual configuration via Console is required
    console.log(`Please manually add domain via Firebase Console: ${domain}`);
  } catch (error) {
    console.error('Error:', error);
  }
}

addAuthorizedDomain('your-domain.com');
```

> **Note:** Firebase doesn't provide a programmatic API for managing authorized domains. Configuration must be done via the Firebase Console.

---

## 📞 Support

For more information, see:
- [Firebase Authentication Documentation](https://firebase.google.com/docs/auth)
- [Authorized Domains Help](https://support.google.com/firebase/answer/9078678)
- Project: [ZimObservatory](https://github.com/pkandira22-alt/ZimObservatory)
