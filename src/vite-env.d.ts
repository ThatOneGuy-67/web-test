/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SCREEN_MIRROR_FIREBASE_API_KEY?: string;
  readonly VITE_SCREEN_MIRROR_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_SCREEN_MIRROR_FIREBASE_DATABASE_URL?: string;
  readonly VITE_SCREEN_MIRROR_FIREBASE_PROJECT_ID?: string;
  readonly VITE_SCREEN_MIRROR_FIREBASE_APP_ID?: string;
  readonly VITE_SCREEN_MIRROR_RECAPTCHA_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
