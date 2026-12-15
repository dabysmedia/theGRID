# theGRID for iOS

The React Native (Expo) app. It is a second client of the web app's API and is built slowly, one tracker at a time.

## The rule

The web app is what people use every day, so this folder stays in its own lane:

- All app code lives in `mobile/`. Nothing here is imported by the web app.
- The app never changes web code, the API, auth or the database schema. If the app needs something the web app would have to change for, the app waits.
- The web build ignores this folder (`tsconfig.json`, `eslint.config.mjs` and `.dockerignore` at the repo root exclude `mobile`).

## Running it

You need two terminals and the theGRID development build on an iPhone that is on the same Wi-Fi as this computer (see "The development build" below; Expo Go still works, press `s` in Metro to switch to it).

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

   Scan the QR code with the iPhone camera; it opens the development build. After the first time, opening the app goes straight back to the last server it used.

## The development build

The app installed on the iPhone is an EAS development build (`expo-dev-client`), not Expo Go. It holds the native code; the JavaScript still comes from Metro on this computer, so edits hot-reload as before.

- Profile `development` in `eas.json`: internal distribution (ad hoc), only for the iPhones registered to the Apple team.
- Bundle identifier `com.carlosrodriguez.thegrid.dev` is a **placeholder**. Revisit it when the app is named and set up for TestFlight; the App Store build will get its own identifier and App Store Connect record then.
- EAS project: `@itslos/thegrid` on expo.dev. Signing credentials are stored by EAS.

**No rebuild needed** for anything in JavaScript: `src/`, the shared `../src/lib`, styles, images, new screens, and packages that are pure JavaScript. Save and the phone reloads (shake for the dev menu, then Reload if it does not).

**Rebuild needed** when the native side changes:

- adding, removing or upgrading a package that has native code (most `expo-*` modules, anything with an `ios/` folder), or an Expo SDK upgrade. Symptom if you forget: "Cannot find native module …" on the phone;
- changing native settings in `app.json`: name, icon, splash, bundle identifier, scheme, permission texts, `plugins`;
- registering another iPhone (`eas device:create`, then rebuild and let EAS regenerate the provisioning profile);
- the signing certificate or provisioning profile expiring (one year).

To rebuild:

```bash
cd mobile
eas build --profile development --platform ios
```

When it finishes, open the build link on the iPhone and install. It replaces the old build and keeps the app's data, including the signed-in session.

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

## Porting a web screen

The goal is a native copy of the web app: the same content, hierarchy, colours and numbers, built from native views. Read the web source for the screen first (`../src/components`, `../src/app`); it is the specification.

**Where things go**

| What | Where |
| --- | --- |
| Routes (one file per screen) | `src/app/` |
| A feature's components and data hooks | `src/features/<feature>/` |
| Hub areas (one component per area, no props) | `src/features/hub/areas/` |
| Shared controls | `src/ui/` |
| Theme tokens | `src/theme.ts` |

**Sizes and colours.** The web app's root font size is 18px on phones, so use the helpers in `src/theme.ts` with the numbers from the web source: `rem(1)` for `1rem`, `sp(4)` for Tailwind `p-4`, `px(11)` for `text-[11px]`. `px()` is for text sizes only: the web rescales `text-[8px]` to `text-[12px]` with the root font and leaves every other pixel value alone, so `size-[18px]` or `h-[3px]` is the plain number. `<T size>` sets the line height to 1.5× the size, as the web's body does; pass `style={{ lineHeight }}` where the web has a `leading-*` class. For colour mixes use `tint(color, 58)` (`color-mix(... 58%, white)`), `wash(color, 10)` (`... 10%, transparent)`), `alpha(hex, 0.12)`, `white(0.08)`, `fg()`, `mutedFg()`.

**Text** always goes through `<T>` (`src/ui/Text.tsx`): `v` picks a named style (`hudMicro`, `hudLabel`, `areaTitle`, `sm`, `lg`, …), `w` the weight, `c` the colour, `size` an exact size, `tabular` for numbers. Geist is loaded per weight, so never set `fontWeight` directly.

**Touch.** Every tappable thing is a `<Press>` (`src/ui/Press.tsx`): it sinks under the finger and gives a haptic tick. Give it an `accessibilityLabel` when its content is not text, and keep targets at least 44pt (`hitSlop` for small ones). Use `haptic("success")` after a save.

**Data.** `useApi<T>(path)` (`src/data/query.tsx`) GETs a web API path for the signed-in profile and caches it; pass `null` to hold. Write with `apiSend("POST", path, body)`, then call the function from `useLogSaved()` so every screen refetches. The viewed day is `useActiveDate()`; the signed-in profile is `useUser()`. The hub's shared payload is `useDashboard()` (`src/features/hub/data.ts`).

**Shared logic.** Import pure helpers and types from the web app as `@/lib/...` rather than rewriting them. Files that import Prisma, `server-only`, Next or Node cannot be shared; if a type lives in one, copy the type.

**Hub areas.** An area is a `FeedSection` (`src/features/hub/feed/Feed.tsx`): its header is the children, its `detail` is one or more `FeedDetailCard`s, and a full view goes in `FeedMore` with a `FeedMoreToggle` in the header. Nothing in the feed opens a screen of its own; actions (log, add) may open a `Sheet`. Chart marks grow as the area scrolls in: wrap them in `GrowY` / `GrowX` / `Fade` / `Rise` / `Pop` from `feed/marks.tsx`, which also has `DetailHeading`, `MiniStat`, `StatChip` and `GoalLine`. `areas/SleepArea.tsx` is the reference example.

**Charts** are drawn with `react-native-svg` or plain views. SVG gradient ids are global in the browser build, so make them unique with `useId()`.

**Sheets and forms.** `Sheet`, `Button`, `Field` and `Segmented` are in `src/ui/`.

**Checking your work.** `npm run typecheck`, then look at it: the app also runs in a browser (`npx expo start --web`), which is how screens are checked on a machine without a Mac.

## TestFlight and over-the-air updates

Store builds (`eas build -p ios --profile production`) are `com.itslos.thegrid`, talk to `https://api.thegridfit.com` (`EXPO_PUBLIC_API_URL` in `eas.json`; itslos.com until 2026-12-14, which some networks block) and sign with the local credentials in `credentials.json` (gitignored; the files live in `C:\Users\carbh\.app-store\thegrid`). Submit with `APP_VARIANT=production eas submit -p ios --profile production --latest`.

JavaScript-only changes can go to installed store builds without a new build:

```bash
cd mobile
npm run update:production -- --message "what changed"
```

Always use that script (`scripts/publish-ota.mjs`), never a bare `eas update`, which would ship a bundle with no server address. It refuses unless the whole repo is committed and HEAD is `origin/mobile-app`, the EAS `production` environment's `EXPO_PUBLIC_API_URL` matches `eas.json`, and the server answers there. Then it bundles the app itself, checks the address is in the bundle, and publishes exactly those files. To move the server, change `eas.json` and the EAS variable together (`eas env:update production --variable-name EXPO_PUBLIC_API_URL --value <address> --non-interactive`). Phones pick the update up on their next launch and run it on the launch after.

When the address changes, the app carries its session over once (`src/api/handover.ts`, `PREVIOUS_API_URLS`), so nobody has to sign in again.

`runtimeVersion` follows the app `version` (0.1.0). An update only reaches builds with the same version, so **when the native side changes (see "Rebuild needed" above), raise `version` in `app.json`** before the next store build. Otherwise an update needing the new native code could reach older builds and crash them.
