# Screen Mirror setup

This branch adds a basic host-and-viewer screen-sharing flow. Firebase stores room membership and WebRTC signaling; it does not store the video. Video/audio travels directly between the host and each viewer using WebRTC.

## 1. Use the existing test branch

In your local copy of the repository:

~~~powershell
git fetch origin
git checkout feature/iphone-screen-share
git pull
~~~

Do not merge the draft pull request into main until you have tested it.

## 2. Enable Anonymous Authentication

1. Open the Firebase Console and select the separate project named **Screen Mirror** (screen-mirror-tog).
2. Open **Build → Authentication** and click **Get started** if necessary.
3. Open **Sign-in method**.
4. Select **Anonymous**, enable it, and save.

The page signs hosts and viewers in anonymously so Firebase rules can identify each participant. No email/password account is required.

## 3. Publish the Realtime Database rules

1. In the same Firebase project, open **Build → Realtime Database**.
2. Open the **Rules** tab for the Screen Mirror database.
3. Open database.rules.json in this repository and copy the entire JSON file into the Rules editor.
4. Click **Publish**.

Do not replace these rules with public read/write rules. The rules allow a host to create and control a room, let a viewer add only their own authenticated UID to an open room, and restrict each WebRTC offer, answer, and ICE-candidate path to the relevant participants.

## 4. Add the Firebase settings locally

In the repository root, create a file named .env.local. Copy the values below and replace the API key placeholder with the apiKey from **Firebase Console → Project settings → General → Your apps → Screen Mirror Web**.

~~~env
VITE_SCREEN_MIRROR_FIREBASE_API_KEY=PASTE_YOUR_FIREBASE_WEB_API_KEY
VITE_SCREEN_MIRROR_FIREBASE_AUTH_DOMAIN=screen-mirror-tog.firebaseapp.com
VITE_SCREEN_MIRROR_FIREBASE_DATABASE_URL=https://screen-mirror-tog-default-rtdb.firebaseio.com
VITE_SCREEN_MIRROR_FIREBASE_PROJECT_ID=screen-mirror-tog
VITE_SCREEN_MIRROR_FIREBASE_APP_ID=1:394389158852:web:5ffd5a4e7bec8d07cec291

# Leave blank for local testing unless you have a separate localhost-enabled test key.
VITE_SCREEN_MIRROR_RECAPTCHA_SITE_KEY=
~~~

The variable names must start with VITE_SCREEN_MIRROR_. Do not use the existing VITE_FIREBASE_* variables, because those belong to the other Firebase feature in this repository. Do not commit .env.local.

## 5. Start the app and test both sides

Run these commands from the repository folder:

~~~powershell
npm install
npm run dev
~~~

Vite uses port 8080 in this project. Open http://localhost:8080/screenshare in Chrome or Edge.

**Test the host:**
1. Click **Start sharing**.
2. Choose the screen or app window you want to share.
3. The page should show an 8-character room code.

**Test a viewer:**
1. Open an Incognito window or a different browser on the same PC.
2. Open http://localhost:8080/screenshare.
3. Enter the room code and click **Join room**.
4. The host's screen should appear in the viewer window. If the browser blocks playback, click **Tap to play stream**.

Use a separate Incognito session or browser for the viewer so it receives a different anonymous Firebase user ID.

## 6. Test with your iPhone

1. Start Mirlow on the Windows PC.
2. Connect the iPhone to the same Wi-Fi network and use Control Centre → Screen Mirroring to select the PC.
3. On the PC, open the Screen Mirror page and click **Start sharing**.
4. Choose the Mirlow window in the browser's screen picker.
5. Give viewers the room code or copy the invite link.

The iPhone is not connecting directly to the website through AirPlay. Mirlow receives AirPlay locally; the browser captures that window and WebRTC sends it to viewers.

## 7. Configure GitHub Actions for a deployed build

For a GitHub Actions build, open the repository's **Settings → Secrets and variables → Actions → Variables** and add these repository variables:

- VITE_SCREEN_MIRROR_FIREBASE_API_KEY
- VITE_SCREEN_MIRROR_FIREBASE_AUTH_DOMAIN
- VITE_SCREEN_MIRROR_FIREBASE_DATABASE_URL
- VITE_SCREEN_MIRROR_FIREBASE_PROJECT_ID
- VITE_SCREEN_MIRROR_FIREBASE_APP_ID
- VITE_SCREEN_MIRROR_RECAPTCHA_SITE_KEY

Use the same values as in .env.local. The Firebase web config and reCAPTCHA site key are public browser configuration, not server secrets. Never put a Firebase Admin SDK private key in a VITE_ variable.

The branch's CI (build) workflow passes these variables into its build step, but that workflow only runs lint/tests/build; it does not publish a GitHub Pages deployment. Test locally first, then use the repository's configured Pages deployment process to publish this branch when you are ready.

## 8. App Check

The web app initializes reCAPTCHA Enterprise App Check when VITE_SCREEN_MIRROR_RECAPTCHA_SITE_KEY is present. Use the same site key registered for Screen Mirror Web in Firebase App Check. Your registered domain must match the actual deployed site.

For local development, leave that variable blank unless you created a separate key for localhost. Keep Realtime Database App Check enforcement **off** while testing. After the deployed site sends valid App Check tokens and the Firebase App Check metrics confirm it, you can turn on Realtime Database enforcement.

## Troubleshooting

- **Anonymous sign-in is disabled:** enable Anonymous in Firebase Authentication → Sign-in method.
- **Firebase permission denied:** publish database.rules.json to the Screen Mirror Realtime Database, and confirm you selected the screen-mirror-tog project.
- **Firebase not configured:** check the .env.local spelling and restart npm run dev after editing it.
- **Viewer joins but video never appears:** try both devices/browsers on a normal home network. This MVP uses STUN only and has no TURN relay, so some school/work networks, VPNs, or strict NATs may block peer-to-peer connections.
- **Audio is missing:** the operating system and browser must offer an audio track for the selected screen/window. Some window-capture options provide video only.

For the first test, use one host and one viewer. Each additional viewer creates another direct connection and increases the host's upload and encoding load.
