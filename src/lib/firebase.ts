import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getDatabase, type Database } from "firebase/database";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";

// Screen Mirror deliberately uses its own named Firebase app and its own
// Firebase project. It must not share TOG's Web Chat database or quotas.
const config = {
  apiKey: import.meta.env.VITE_SCREEN_MIRROR_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_SCREEN_MIRROR_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_SCREEN_MIRROR_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_SCREEN_MIRROR_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_SCREEN_MIRROR_FIREBASE_APP_ID,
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
  const existingApp = getApps().find((item) => item.name === "screen-mirror");
  app = existingApp ?? initializeApp(config, "screen-mirror");

  // Initialize App Check before Auth/Realtime Database are used.
  // Keep enforcement disabled in Firebase Console until this build is deployed
  // and the App Check metrics show valid requests.
  const recaptchaKey = import.meta.env.VITE_SCREEN_MIRROR_RECAPTCHA_SITE_KEY;
  if (recaptchaKey && typeof window !== "undefined" && !existingApp) {
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (error) {
      // Keep development usable while App Check is being configured.
      console.warn("Screen Mirror App Check initialization warning:", error);
    }
  }

  auth = getAuth(app);
  database = getDatabase(app);
}

export function getScreenShareServices(): { auth: Auth; database: Database } {
  if (!auth || !database) {
    throw new Error(
      "Screen Mirror Firebase is not configured. Add the VITE_SCREEN_MIRROR_FIREBASE_* values, then restart or rebuild the site.",
    );
  }

  return { auth, database };
}

export const isAppCheckInitialized = () => appCheck !== null;
