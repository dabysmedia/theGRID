const path = require("path")
const { getDefaultConfig } = require("expo/metro-config")

const projectRoot = __dirname
const webLib = path.resolve(projectRoot, "../src/lib")

const config = getDefaultConfig(projectRoot)

// The app reads the web app's domain logic where it already lives, as
// `@/lib/...` (see tsconfig.json). It never writes there: the web app owns
// those files, and if one changes in a way the app can't use, the app adapts.
config.watchFolders = [webLib]

// Packages a shared file imports must come from the app's own node_modules,
// not the web app's: resolve them as if the import were written in mobile/.
// `lucide-react` is the one swap: the same icons, drawn natively.
const appOrigin = path.join(projectRoot, "package.json")
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromWebLib = context.originModulePath.startsWith(webLib + path.sep)
  if (fromWebLib && !moduleName.startsWith(".") && !moduleName.startsWith("@/")) {
    const name = moduleName === "lucide-react" ? "lucide-react-native" : moduleName
    return context.resolveRequest({ ...context, originModulePath: appOrigin }, name, platform)
  }
  return context.resolveRequest(context, moduleName, platform)
}

module.exports = config
