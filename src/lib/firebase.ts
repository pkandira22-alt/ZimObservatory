import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const GOOGLE_WORKSPACE_SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/spreadsheets',
]);

export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_WORKSPACE_SCOPES) {
  googleAuthProvider.addScope(scope);
}

/**
 * Authorized domains for Firebase Authentication
 * Keep this updated when adding new deployment domains
 * See FIREBASE_DOMAIN_CONFIGURATION.md for details
 */
export const AUTHORIZED_DOMAINS = [
  'pkandira22-alt.github.io',           // GitHub Pages
  'zimbobservatory.ai.studio',          // AI Studio preview
  'zimobservatory-backend.onrender.com', // Production (Render)
  'localhost:3000',                     // Development only
];

/**
 * Check if current domain is authorized
 * Logs helpful error message if domain is not authorized
 */
export function checkAuthorizationDomain(): void {
  const currentDomain = window.location.hostname;
  const isAuthorized = AUTHORIZED_DOMAINS.some(domain => {
    return domain === currentDomain || domain.endsWith(currentDomain);
  });

  if (!isAuthorized && window.location.hostname !== 'localhost') {
    console.warn(
      `⚠️ Firebase Warning: Domain "${currentDomain}" may not be authorized.\n` +
      `Authorized domains: ${AUTHORIZED_DOMAINS.join(', ')}\n` +
      `See FIREBASE_DOMAIN_CONFIGURATION.md for instructions on adding your domain.`
    );
  }
}

/**
 * Handle Firebase authentication errors with helpful messages
 */
export function getAuthErrorMessage(errorCode: string): string {
  const errorMap: Record<string, string> = {
    'auth/unauthorized-domain': 
      `Your domain is not authorized for Firebase Authentication. ` +
      `See FIREBASE_DOMAIN_CONFIGURATION.md for setup instructions.`,
    'auth/operation-not-supported-in-this-environment':
      `Authentication is not supported from this origin. Ensure your domain is ` +
      `added to Firebase Console → Authentication → Authorized domains.`,
    'auth/invalid-api-key':
      `Firebase configuration error. Check firebase-applet-config.json.`,
    'auth/network-request-failed':
      `Network error. Check your internet connection and CORS configuration.`,
    'auth/popup-blocked':
      `Sign-in popup was blocked. Please allow popups for this site.`,
    'auth/popup-closed-by-user':
      `Sign-in was cancelled by the user.`,
  };

  return errorMap[errorCode] || `Authentication error: ${errorCode}`;
}

// Check domain authorization on module load
checkAuthorizationDomain();
