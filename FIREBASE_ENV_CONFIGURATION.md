# Firebase Configuration for Different Deployment Environments

## Development Environment (.env.development)

```env
# Local development
VITE_FIREBASE_API_KEY=AIzaSyDyAMlAPQmuIUK06HPJCKuvhJIGdj2tSnk
VITE_FIREBASE_AUTH_DOMAIN=burnished-nucleus-wsmzh.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=burnished-nucleus-wsmzh
VITE_FIREBASE_STORAGE_BUCKET=burnished-nucleus-wsmzh.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=846329489525
VITE_FIREBASE_APP_ID=1:846329489525:web:919adef7b92ca2b1a0f03c
VITE_AUTHORIZED_DOMAINS=localhost:3000,zimbobservatory.ai.studio
```

## Staging Environment (.env.staging)

```env
# Staging/Preview deployment (e.g., Render, Vercel, etc.)
VITE_FIREBASE_API_KEY=AIzaSyDyAMlAPQmuIUK06HPJCKuvhJIGdj2tSnk
VITE_FIREBASE_AUTH_DOMAIN=burnished-nucleus-wsmzh.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=burnished-nucleus-wsmzh
VITE_FIREBASE_STORAGE_BUCKET=burnished-nucleus-wsmzh.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=846329489525
VITE_FIREBASE_APP_ID=1:846329489525:web:919adef7b92ca2b1a0f03c
VITE_AUTHORIZED_DOMAINS=zimobservatory-staging.onrender.com,zimbobservatory.ai.studio
```

## Production Environment (.env.production)

```env
# Production deployment (custom domain or primary deployment)
VITE_FIREBASE_API_KEY=AIzaSyDyAMlAPQmuIUK06HPJCKuvhJIGdj2tSnk
VITE_FIREBASE_AUTH_DOMAIN=burnished-nucleus-wsmzh.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=burnished-nucleus-wsmzh
VITE_FIREBASE_STORAGE_BUCKET=burnished-nucleus-wsmzh.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=846329489525
VITE_FIREBASE_APP_ID=1:846329489525:web:919adef7b92ca2b1a0f03c
# Update with your production domain
VITE_AUTHORIZED_DOMAINS=zimobservatory-backend.onrender.com,yourcompany.gov.zw,zimbobservatory.ai.studio
```

---

## Instructions

### For Vite Projects:

1. Create `.env.development`, `.env.staging`, `.env.production` files in the project root
2. Copy the appropriate configuration above
3. Update `VITE_AUTHORIZED_DOMAINS` with your actual deployment domains
4. Vite automatically loads the correct env file based on the command:
   - `npm run dev` → loads `.env.development`
   - `npm run build` → loads `.env.production`

### For Other Build Systems:

Adapt the environment variable names to your build tool:
- **Next.js:** Use `NEXT_PUBLIC_` prefix
- **Create React App:** Use `REACT_APP_` prefix
- **Custom:** Configure based on your build system

---

## Firebase Project Details

| Property | Value |
|----------|-------|
| Project Name | burnished-nucleus-wsmzh |
| Project ID | burnished-nucleus-wsmzh |
| App ID | 1:846329489525:web:919adef7b92ca2b1a0f03c |
| OAuth Client ID | 846329489525-dkuj09qqvlb911jtj9k6d855dd09naav.apps.googleusercontent.com |

---

## ⚠️ Important Security Notes

1. **Never commit credentials to version control**
   - Add `.env*` to `.gitignore` (if not already)
   - API keys here are from public Firebase config (safe to commit via JSON)

2. **Keep sensitive keys secure**
   - For server-side use, store keys in environment variables
   - Use Firebase Admin SDK credentials only on secure servers

3. **Authorized domains**
   - Add all domains before deploying to production
   - Firebase requires HTTPS for all domains except localhost
   - Changes may take 5-10 minutes to propagate

---

## Deployment Checklist

- [ ] Copy appropriate `.env.*` file for your environment
- [ ] Update `VITE_AUTHORIZED_DOMAINS` with your actual domains
- [ ] Add domains to [Firebase Console](https://console.firebase.google.com)
- [ ] Verify HTTPS is enabled on all production domains
- [ ] Test authentication before deploying to users
- [ ] Monitor Firebase Console logs for auth errors

---

## See Also

- [FIREBASE_DOMAIN_CONFIGURATION.md](./FIREBASE_DOMAIN_CONFIGURATION.md) - Domain setup guide
- [firebase-applet-config.json](./firebase-applet-config.json) - Firebase client config
- [src/lib/firebase.ts](./src/lib/firebase.ts) - Firebase initialization code
