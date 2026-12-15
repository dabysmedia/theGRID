#!/usr/bin/env node
/**
 * `npm run check:worklets` — finds calls, inside code that runs on the UI thread, to functions that
 * are not worklets. On a phone such a call throws ("Tried to synchronously call a Remote Function")
 * and takes Expo Go down; in the browser build every worklet runs on the JS thread, so it works there
 * and a web check never shows it. Typical slip: `sp(6)` or `mutedFg(0.4)` inside useAnimatedStyle —
 * work the value out outside the worklet and read the number or colour instead.
 *
 * Checks the bodies of useAnimatedStyle / useAnimatedProps / useDerivedValue / useAnimatedReaction /
 * useAnimatedScrollHandler / useFrameCallback, functions marked "worklet", and gesture callbacks
 * (skipped when their config says `runOnJS: true`). Exits 1 when it finds any.
 */
const fs = require("fs")
const path = require("path")
const parser = require("@babel/parser")
const traverse = require("@babel/traverse").default

const root = path.resolve(__dirname, "..")
const HOOKS = new Set([
  "useAnimatedStyle",
  "useAnimatedProps",
  "useDerivedValue",
  "useAnimatedReaction",
  "useAnimatedScrollHandler",
  "useFrameCallback",
])
// Worklets from Reanimated, and plain globals that exist on the UI runtime.
const SAFE = new Set([
  "interpolate",
  "interpolateColor",
  "withTiming",
  "withSpring",
  "withDelay",
  "withSequence",
  "withRepeat",
  "withDecay",
  "withClamp",
  "clamp",
  "runOnJS",
  "runOnUI",
  "scheduleOnRN",
  "scheduleOnUI",
  "scrollTo",
  "measure",
  // The UI runtime has its own, run once a frame (react-native-worklets).
  "requestAnimationFrame",
  "cancelAnimation",
  "Number",
  "String",
  "Boolean",
  "isNaN",
  "parseFloat",
  "parseInt",
])
const GLOBAL_OBJECTS = new Set(["Math", "Number", "JSON", "Object", "Array", "String", "console", "Date"])
const SHARED_VALUE_METHODS = new Set(["value", "get", "set", "modify"])
const GESTURE_CALLBACKS = new Set([
  "onBegin",
  "onStart",
  "onActivate",
  "onUpdate",
  "onChange",
  "onEnd",
  "onDeactivate",
  "onFinalize",
  "onTouchesDown",
  "onTouchesMove",
  "onTouchesUp",
  "onTouchesCancelled",
])

const isWorkletFn = (fn) =>
  fn?.body?.type === "BlockStatement" && fn.body.directives.some((d) => d.value.value === "worklet")
const isInside = (p, ancestor) => {
  for (let q = p; q; q = q.parentPath) if (q === ancestor) return true
  return false
}
const runsOnJS = (objectPath) =>
  objectPath.node.properties.some(
    (prop) => prop.type === "ObjectProperty" && prop.key.name === "runOnJS" && prop.value.value === true,
  )

function files(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name)
    if (fs.statSync(full).isDirectory()) files(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

const found = []
for (const file of files(path.join(root, "src"))) {
  const code = fs.readFileSync(file, "utf8")
  if (!/reanimated|gesture-handler|worklet/.test(code)) continue
  const ast = parser.parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] })

  const worklets = new Set()
  traverse(ast, {
    FunctionDeclaration(p) {
      if (isWorkletFn(p.node)) worklets.add(p.node.id.name)
    },
    VariableDeclarator(p) {
      const init = p.node.init
      if (init && /FunctionExpression$/.test(init.type) && isWorkletFn(init)) worklets.add(p.node.id.name)
    },
  })

  const check = (fnPath, where) => {
    fnPath.traverse({
      CallExpression(call) {
        const callee = call.node.callee
        let name
        if (callee.type === "Identifier") {
          name = callee.name
          if (SAFE.has(name) || worklets.has(name)) return
          const binding = call.scope.getBinding(name)
          if (binding && isInside(binding.path, fnPath)) return // declared inside the worklet
        } else if (callee.type === "MemberExpression" && callee.object.type === "Identifier") {
          const object = callee.object.name
          if (GLOBAL_OBJECTS.has(object) || SHARED_VALUE_METHODS.has(callee.property.name)) return
          const binding = call.scope.getBinding(object)
          if (!binding || !(binding.kind === "module" || binding.scope.path.isProgram())) return
          name = `${object}.${callee.property.name}`
        } else return
        found.push(`${path.relative(root, file)}:${call.node.loc.start.line}  ${name}()  in ${where}`)
      },
    })
  }

  traverse(ast, {
    "ArrowFunctionExpression|FunctionExpression|FunctionDeclaration"(p) {
      const parent = p.parentPath
      let where = null
      if (isWorkletFn(p.node)) where = "a worklet"
      else if (parent.isCallExpression() && HOOKS.has(parent.node.callee.name)) where = parent.node.callee.name
      else if (parent.isObjectProperty() && GESTURE_CALLBACKS.has(parent.node.key.name)) {
        if (!runsOnJS(parent.parentPath)) where = `gesture ${parent.node.key.name}`
      }
      if (!where) return
      check(p, where)
      p.skip()
    },
  })
}

if (found.length) {
  console.log("Calls to non-worklet functions on the UI thread (these crash on a phone):\n")
  for (const line of found) console.log("  " + line)
  process.exit(1)
}
console.log("Worklets: no calls to non-worklet functions.")
