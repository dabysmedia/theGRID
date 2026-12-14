/**
 * app.json holds the config; this only picks the bundle identifier by build.
 *
 * - Store builds (eas.json profile "production" sets APP_VARIANT=production):
 *   com.itslos.thegrid, the App Store Connect / TestFlight app.
 * - Everything else (the development build, `expo start`): the placeholder
 *   com.carlosrodriguez.thegrid.dev, so both install side by side on one iPhone.
 *
 * Changing either identifier later means a new App Store Connect record (or a
 * new dev build) and everyone signing in again, so leave them be.
 */
const STORE_BUNDLE_ID = "com.itslos.thegrid"

module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== "production") return config
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: STORE_BUNDLE_ID },
  }
}
