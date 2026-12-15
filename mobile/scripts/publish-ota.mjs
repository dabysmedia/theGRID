#!/usr/bin/env node
/*
 * The only way to publish an over-the-air update to the store app:
 *
 *   npm run update:production -- --message "what changed, in plain words"
 *
 * Refuses unless the update would talk to the right server and holds exactly the pushed code:
 *   1. eas.json's production EXPO_PUBLIC_API_URL is the address (one place to change it);
 *   2. the whole repo is committed (the app also bundles ../src/lib) and HEAD is origin/mobile-app;
 *   3. the EAS "production" environment holds the same address;
 *   4. the server answers there, with the session hand-over the app relies on;
 *   5. it bundles the app itself with that address, checks the address is in the bundle,
 *      and publishes those exact files (`eas update --skip-bundler`).
 * Then it discards what publishing writes into app.json.
 */
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const BRANCH = "mobile-app"
const CHANNEL = "production"
const ENVIRONMENT = "production"
const OUT_DIR = "dist" // gitignored
const out = path.join(appDir, OUT_DIR)

function fail(reason) {
  console.error(`\n✗ Not published: ${reason}\n`)
  process.exit(1)
}

function step(text) {
  console.log(`• ${text}`)
}

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { cwd: appDir, encoding: "utf8", ...opts })
  if (result.error) fail(`${path.basename(command)} could not start: ${result.error.message}`)
  return result
}

function git(...args) {
  const result = run("git", args)
  if (result.status !== 0) fail(`git ${args.join(" ")} failed: ${(result.stderr || "").trim()}`)
  return result.stdout.trim()
}

/** eas-cli and expo run through node directly: no shell, so the message needs no quoting. */
const npmRoot = run(process.platform === "win32" ? "npm.cmd" : "npm", ["root", "-g"], { shell: process.platform === "win32" })
const easCli = path.join(npmRoot.stdout.trim(), "eas-cli", "bin", "run")
const expoCli = path.join(appDir, "node_modules", "expo", "bin", "cli")
if (!existsSync(easCli)) fail(`eas-cli isn't installed globally (looked for ${easCli}). npm install -g eas-cli`)
if (!existsSync(expoCli)) fail("the app's packages aren't installed. Run npm ci in mobile/.")
const eas = (args, opts) => run(process.execPath, [easCli, ...args], opts)

// Arguments: only the message.
const argv = process.argv.slice(2)
let message = ""
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i]
  if (arg === "--message" || arg === "-m") message = argv[++i] ?? ""
  else if (arg.startsWith("--message=")) message = arg.slice("--message=".length)
  else if (arg === "--non-interactive") continue
  else fail(`unknown option ${arg}. Only --message is taken.`)
}
if (!message.trim()) fail('say what changed: npm run update:production -- --message "what changed, in plain words"')

// 1. The address.
const easJson = JSON.parse(readFileSync(path.join(appDir, "eas.json"), "utf8"))
const expected = easJson?.build?.production?.env?.EXPO_PUBLIC_API_URL
if (typeof expected !== "string" || !/^https:\/\/[^/\s]+$/.test(expected)) {
  fail(`eas.json build.production.env.EXPO_PUBLIC_API_URL must be an https address with no path; it is ${expected}.`)
}
step(`server address: ${expected}`)

// 2. The code.
const dirty = git("status", "--porcelain", "--untracked-files=all")
if (dirty) fail(`the repo has uncommitted changes, and the update would ship them:\n${dirty}`)
git("fetch", "--quiet", "origin", BRANCH)
const head = git("rev-parse", "HEAD")
const pushed = git("rev-parse", `origin/${BRANCH}`)
if (head !== pushed) {
  fail(`HEAD (${head.slice(0, 7)}) isn't origin/${BRANCH} (${pushed.slice(0, 7)}). Publish exactly what's pushed: push or pull first.`)
}
step(`code: ${head.slice(0, 7)}, committed and pushed to ${BRANCH}`)

// 3. The EAS environment agrees.
const env = eas(["env:get", ENVIRONMENT, "--variable-name", "EXPO_PUBLIC_API_URL", "--format", "short", "--non-interactive"])
const easValue = env.stdout
  .split(/\r?\n/)
  .find((line) => line.startsWith("EXPO_PUBLIC_API_URL="))
  ?.slice("EXPO_PUBLIC_API_URL=".length)
  .trim()
if (easValue !== expected) {
  fail(
    `EAS environment "${ENVIRONMENT}" has EXPO_PUBLIC_API_URL=${easValue ?? "(unset)"}, eas.json says ${expected}.\n` +
      `  Make them match: eas env:update ${ENVIRONMENT} --variable-name EXPO_PUBLIC_API_URL --value <address> --non-interactive`,
  )
}
step(`EAS environment "${ENVIRONMENT}" agrees`)

// 4. The server is there, and has what this app needs.
const build = await fetch(`${expected}/api/build`).catch(() => null)
if (!build?.ok) fail(`${expected}/api/build answered ${build?.status ?? "nothing"}. Is the server up at that address?`)
// The app carries its session over from the previous address (src/api/handover.ts). Remove this
// check with the hand-over. 401 or 403 means the route exists; 404 means deploy the server first.
const handover = await fetch(`${expected}/api/auth/handover/accept`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-grid-client": "ios" },
  body: "{}",
}).catch(() => null)
if (handover?.status !== 401 && handover?.status !== 403) {
  fail(`${expected}/api/auth/handover/accept answered ${handover?.status ?? "nothing"}: deploy the server first.`)
}
step("server answers, with the session hand-over")

// 5. Bundle with that address, check it, publish those files.
rmSync(out, { recursive: true, force: true })
step("bundling for iOS…")
const exported = run(
  process.execPath,
  [expoCli, "export", "--platform", "ios", "--output-dir", OUT_DIR, "--dump-sourcemap", "--dump-assetmap"],
  { stdio: "inherit", env: { ...process.env, EXPO_PUBLIC_API_URL: expected, EXPO_NO_DOTENV: "1" } },
)
if (exported.status !== 0) fail("the iOS bundle didn't build (see above).")
const jsDir = path.join(out, "_expo", "static", "js", "ios")
const bundles = existsSync(jsDir) ? readdirSync(jsDir).filter((f) => /\.(hbc|js)$/.test(f)) : []
if (!bundles.length) fail(`no iOS bundle in ${jsDir}.`)
if (!bundles.some((f) => readFileSync(path.join(jsDir, f)).includes(expected))) {
  fail(`the bundle doesn't contain ${expected}; it would ship talking to the wrong server.`)
}
step(`bundle holds ${expected}`)

const published = eas(
  [
    "update",
    "--channel", CHANNEL,
    "--environment", ENVIRONMENT,
    "--platform", "ios",
    "--skip-bundler",
    "--input-dir", OUT_DIR,
    "--message", message,
    "--non-interactive",
  ],
  { stdio: "inherit" },
)
// Publishing writes a top-level runtimeVersion and Android permissions into app.json; iOS sets its
// runtime under ios.runtimeVersion, and there is no Android app.
run("git", ["checkout", "--", "app.json"])
rmSync(out, { recursive: true, force: true })
if (published.status !== 0) fail("eas update failed (see above).")
console.log(`\n✓ Published ${head.slice(0, 7)} to "${CHANNEL}", talking to ${expected}.`)
