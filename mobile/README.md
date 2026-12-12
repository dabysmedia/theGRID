# theGRID for iOS

The React Native (Expo) app. It is a second client of the web app's API and is built slowly, one tracker at a time.

## The rule

The web app is what people use every day, so this folder stays in its own lane:

- All app code lives in `mobile/`. Nothing here is imported by the web app.
- The app never changes web code, the API, auth or the database schema. If the app needs something the web app would have to change for, the app waits.
- The web build ignores this folder (`tsconfig.json`, `eslint.config.mjs` and `.dockerignore` at the repo root exclude `mobile`).

## Running it

You need two terminals and the Expo Go app on an iPhone that is on the same Wi-Fi as this computer.

1. Start a local copy of the web server on demo data:

   ```bash
   cd mobile
   npm run api
   ```

   This runs the web app's own `dev:demo` script on port 3100, against `prisma/demo.db` (fake profiles, PIN `1234`). It never touches `prisma/dev.db` or the live server.

2. Start the app:

   ```bash
   cd mobile
   npm start
   ```

   Scan the QR code with the iPhone camera.

In development the app finds the server on its own: it uses the address the phone loaded the app from, on port 3100. To point it somewhere else, put the address in `mobile/.env.local`:

```
EXPO_PUBLIC_API_URL=http://192.168.1.20:3100
```

A release build has no default server. It only talks to the one named in `EXPO_PUBLIC_API_URL`.

## How it fits together

- **Sign-in** uses the web app's existing endpoints (`/api/users`, `/api/users/unlock`, `/api/users/session`) and the same session cookie. iOS keeps the cookie and sends it back; the app stores no token of its own. See `src/api`.
- **Shared logic** is read from the web app's `src/lib` in place, imported as `@/lib/...`. The app's own files are imported as `~/...`. Only files with no server or browser dependencies can be shared this way.
- **Screens** live in `src/app` (Expo Router). Signed-out users see `unlock.tsx`; signed-in users see `index.tsx`.

## Checks

```bash
npm run typecheck
npx expo export --platform ios   # proves the app bundles
```
