# Firebase Authentication Setup for ZimObservatory

**Status:** ✅ Configured  
**Firebase Project:** burnished-nucleus-wsmzh  
**Last Updated:** December 6, 2024

---

## 🚀 Quick Fix (30 Seconds)

If you're seeing `auth/unauthorized-domain` error:

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Select project: **burnished-nucleus-wsmzh**
3. **Authentication** → **Settings** → **Authorized domains**
4. Click **Add domain** and enter your domain (e.g., `zimobservatory-backend.onrender.com`)
5. Click **Save**
6. Clear browser cache and reload

---

## 📋 Configuration Summary

### Firebase Project Details

```
Project ID:        burnished-nucleus-wsmzh
Project Number:    846329489525
API Key:           AIzaSyDyAMlAPQmuIUK06HPJCKuvhJIGdj2tSnk
Auth Domain:       burnished-nucleus-wsmzh.firebaseapp.com
App ID:            1:846329489525:web:919adef7b92ca2b1a0f03c
OAuth Client ID:   846329489525-dkuj09qqvlb911jtj9k6d855dd09naav.apps.googleusercontent.com
```

### Current Authorized Domains

| Domain | Environment | Status |
|--------|-------------|--------|
| `zimbobservatory.ai.studio` | AI Studio Preview | ✅ Active |
| `zimobservatory-backend.onrender.com` | Production (Render) | ⚠️ To be added |
| `localhost:3000` | Local Development | ⚠️ To be added |
| `yourcompany.gov.zw` | Custom Domain | ⚠️ To be added |

---

## 🔧 Setup Steps

### Step 1: Access Firebase Console

```bash
# Navigate to Firebase Console
https://console.firebase.google.com

# Select the project
# Project: burnished-nucleus-wsmzh
```

### Step 2: Configure Authentication

1. Click **Authentication** in the left sidebar
2. Click **Settings** (gear icon)
3. Go to the **Authentication** tab
4. Scroll to **Authorized domains** section

### Step 3: Add Your Domain

1. Click **Add domain**
2. Enter your domain (examples):
   - `zimobservatory-backend.onrender.com` (Render deployment)
   - `app.yourcompany.gov.zw` (Custom domain)
   - `localhost:3000` (Local development only)
3. Click **Save**
4. Wait 5-10 minutes for changes to propagate

### Step 4: Verify Configuration

```bash
# Test your domain
curl -v "https://your-domain.com/"

# Check browser console for auth errors
# Press F12 → Console tab → Look for Firebase auth messages
```

---

## 🛠️ Deployment-Specific Instructions

### Deploy to Render

If deploying to Render (e.g., `zimobservatory-backend.onrender.com`):

1. **In Firebase Console:**
   - Add domain: `zimobservatory-backend.onrender.com`

2. **In Render Dashboard:**
   - Ensure HTTPS is enabled (default)
   - Configure custom domain if needed
   - Set environment variables from `.env.production`

3. **In Application:**
   - Update `AUTHORIZED_DOMAINS` in [`src/lib/firebase.ts`](/workspaces/ZimObservatory/src/lib/firebase.ts)
   - Add the Render domain to the list

### Deploy to Custom Domain

If deploying to a custom domain (e.g., `app.gov.zw`):

1. **In Firebase Console:**
   - Add domain: `app.gov.zw`

2. **DNS Configuration:**
   - Point your domain to your deployment platform
   - Ensure SSL/TLS certificate is valid

3. **In Application:**
   - Update `AUTHORIZED_DOMAINS` in [`src/lib/firebase.ts`](/workspaces/ZimObservatory/src/lib/firebase.ts)

### Deploy to localhost (Development)

For local development:

1. **In Firebase Console:**
   - Add domain: `localhost:3000`

2. **Run locally:**
   ```bash
   npm install
   npm run dev
   # or
   npm start
   ```

3. **Access at:** `http://localhost:3000`
   - Note: HTTP is allowed for localhost
   - Use HTTPS for all production domains

---

## 🐛 Troubleshooting

### Error: `auth/unauthorized-domain`

**Problem:** Your domain is not in the Firebase authorized domains list.

**Solution:**
1. Add domain to Firebase Console (see Step 3 above)
2. Clear browser cache: `Ctrl+Shift+Delete` (Windows) or `Cmd+Shift+Delete` (Mac)
3. Reload page
4. Wait 5-10 minutes if error persists

**Advanced:**
```javascript
// Open browser console and check domain
console.log(window.location.hostname);

// Check Firebase initialization
firebase.auth().currentUser;
```

### Error: `auth/operation-not-supported-in-this-environment`

**Problem:** Trying to authenticate from an unauthorized origin.

**Solution:**
1. Check exact domain in browser address bar
2. Add that domain to Firebase Console
3. Verify HTTPS is enabled
4. Check CORS configuration in server

### Error: `auth/invalid-api-key`

**Problem:** Firebase configuration is incorrect.

**Solution:**
1. Verify [`firebase-applet-config.json`](/workspaces/ZimObservatory/firebase-applet-config.json) is correct
2. Check API key is not expired
3. Confirm project ID matches

### Authentication works in AI Studio but not in production

**Problem:** Only the preview domain is authorized.

**Solution:**
1. Add your production domain to authorized domains
2. Verify URL in browser matches authorized domain
3. Clear browser cache
4. Use incognito window to test

---

## 🔐 Security Best Practices

### Domain Allowlisting

✅ **Do:**
- Add all domains before production deployment
- Use HTTPS for all domains
- Remove localhost from production authorized domains
- Monitor Firebase Console logs

❌ **Don't:**
- Use wildcard domains unless necessary
- Share API keys in public repositories
- Commit `.env` files with secrets
- Deploy to unauthorized domains

### CORS Configuration

The application already handles CORS:

```javascript
// Server-side CORS handling
const ALLOWED_ORIGINS = [
  'https://zimbobservatory.ai.studio',
  'https://zimobservatory-backend.onrender.com',
  // Add more as needed
];
```

Update in [`server.js`](/workspaces/ZimObservatory/server.js):

```javascript
const allowedOrigins = [
  'https://zimbobservatory.ai.studio',
  'https://zimobservatory-backend.onrender.com',
  'https://yourcompany.gov.zw'
];

app.use(cors({
  origin: allowedOrigins,
  credentials: true
}));
```

---

## 📊 Monitoring & Logs

### View Authentication Logs in Firebase Console

1. **Authentication** → **Logs**
2. See recent sign-in events, failures, and errors
3. Filter by user or error type

### Common Log Entries

| Event | Meaning |
|-------|---------|
| `signUpPassword` | User created account with password |
| `signInPassword` | User signed in with password |
| `signInGoogle` | User signed in with Google |
| `signInAnonymous` | User signed in anonymously |
| `tokenRefresh` | Firebase token was refreshed |
| `domainError` | Domain not authorized (error) |

---

## 🚀 Deployment Checklist

- [ ] Add all production/staging domains to Firebase Console
- [ ] Verify HTTPS is enabled on all domains
- [ ] Update `AUTHORIZED_DOMAINS` in [`src/lib/firebase.ts`](/workspaces/ZimObservatory/src/lib/firebase.ts)
- [ ] Clear browser cache
- [ ] Test Google sign-in on all domains
- [ ] Check Firebase Console logs for errors
- [ ] Remove localhost from production authorized domains
- [ ] Document deployed domains in this file

---

## 📚 Related Configuration Files

| File | Purpose |
|------|---------|
| [`firebase-applet-config.json`](/workspaces/ZimObservatory/firebase-applet-config.json) | Firebase client configuration |
| [`src/lib/firebase.ts`](/workspaces/ZimObservatory/src/lib/firebase.ts) | Firebase initialization & helpers |
| [`src/middleware/auth.ts`](/workspaces/ZimObservatory/src/middleware/auth.ts) | Backend authentication middleware |
| [`.env.example`](/workspaces/ZimObservatory/.env.example) | Environment variables template |
| [`FIREBASE_ENV_CONFIGURATION.md`](/workspaces/ZimObservatory/FIREBASE_ENV_CONFIGURATION.md) | Env variable setup per environment |
| [`FIREBASE_DOMAIN_CONFIGURATION.md`](/workspaces/ZimObservatory/FIREBASE_DOMAIN_CONFIGURATION.md) | Domain configuration guide |

---

## 🔗 External Resources

- [Firebase Authentication Docs](https://firebase.google.com/docs/auth)
- [Authorized Domains Help](https://support.google.com/firebase/answer/9078678)
- [Firebase Console](https://console.firebase.google.com)
- [ZimObservatory Repository](https://github.com/pkandira22-alt/ZimObservatory)

---

## 📞 Support

For issues or questions:

1. Check [Firebase Console Logs](https://console.firebase.google.com)
2. Review this guide and troubleshooting section
3. Check [ZimObservatory Issues](https://github.com/pkandira22-alt/ZimObservatory/issues)
4. Enable debug logging in browser console

---

**Last Updated:** December 6, 2024  
**Maintained by:** ZimObservatory Team
