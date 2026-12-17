import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getDatabase, type Database } from "firebase/database";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const requiredConfig = [
  config.apiKey,
  config.authDomain,
  config.databaseURL,
  config.projectId,
  config.appId,
];

export const isFirebaseConfigured = requiredConfig.every(
  (value) => typeof value === "string" && value.trim().length > 0,
);

let app: FirebaseApp | null = null;
let appCheck: AppCheck | null = null;
let auth: Auth | null = null;
let database: Database | null = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApp() : initializeApp(config);

  // App Check must be initialized before Auth/Realtime Database are used.
  // Leave enforcement disabled in Firebase Console until this is deployed and tested.
  const recaptchaKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
  if (recaptchaKey && typeof window !== "undefined") {
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (error) {
      // Do not take down the page during setup if the site key is missing or
      // App Check has already been initialized by another module.
      console.warn("Screen Share App Check initialization warning:", error);
    }
  }

  auth = getAuth(app);
  database = getDatabase(app);
}

export function getScreenShareServices(): { auth: Auth; database: Database } {
  if (!auth || !database) {
    throw new Error(
      "Screen Share is not configured yet. Add the Firebase VITE_* values, then rebuild the site.",
    );
  }

  return { auth, database };
}

export const isAppCheckInitialized = () => appCheck !== null;
