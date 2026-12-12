const path = require("path")
const { getDefaultConfig } = require("expo/metro-config")

const config = getDefaultConfig(__dirname)

// The app reads the web app's domain logic where it already lives, as
// `@/lib/...` (see tsconfig.json). It never writes there: the web app owns
// those files, and if one changes in a way the app can't use, the app adapts.
config.watchFolders = [path.resolve(__dirname, "../src/lib")]

module.exports = config
