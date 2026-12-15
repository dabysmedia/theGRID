#!/usr/bin/env node
/**
 * Production backup, run from a developer machine before every deploy that changes the
 * schema (the boot's `prisma db push --accept-data-loss` makes rollbacks destructive).
 *
 *   node scripts/ops/backup-production.mjs <label> [--snapshot]
 *
 * What it does:
 * 1. With --snapshot: asks Railway for a native backup of the volume (kept by Railway,
 *    restorable from the dashboard). Uses the Railway CLI's own login. Railway offers these
 *    only on Pro workspaces; on Hobby it reports that and goes on with the copy below.
 * 2. Over `railway ssh`: takes a consistent copy with SQLite's online backup
 *    (thegrid-snapshot.db), and alongside it the raw volume files (thegrid.db + -wal + -shm)
 *    as they were, and the key files kept next to the database (.env.garmin-key, .env.auth-key:
 *    without them the tokens sealed in the database can't be read). Streams it all down as one tar.gz.
 * 3. Saves everything under ~/thegrid-backups/<yyyy-MM-dd>-<label>/, then proves it restores:
 *    opens a scratch copy of each with SQLite, runs integrity_check, counts every table's rows
 *    and checks the raw set and the snapshot agree. Writes manifest.json.
 *
 * Needs: the Railway CLI logged in, an SSH key registered with Railway, Git Bash's tar.
 * Railway ids default to theGRID production; override with RAILWAY_PROJECT_ID, RAILWAY_SERVICE_ID,
 * RAILWAY_ENVIRONMENT_ID, RAILWAY_VOLUME_INSTANCE_ID.
 */
import { spawn, execFileSync } from "node:child_process"
import { createRequire } from "node:module"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const require = createRequire(import.meta.url)
const Database = require("better-sqlite3")

const ids = {
  project: process.env.RAILWAY_PROJECT_ID ?? "b03c48d0-2bb7-4124-ae1e-e8d2e16be195",
  service: process.env.RAILWAY_SERVICE_ID ?? "07ae4825-6635-4a30-9045-f1275e7feaf0",
  environment: process.env.RAILWAY_ENVIRONMENT_ID ?? "ed4461f3-9dd4-4134-bfd5-98e4c85d3caa",
  volumeInstance: process.env.RAILWAY_VOLUME_INSTANCE_ID ?? "0b1c771d-e3d2-4770-b33f-5adbd91fb0ba",
}

const args = process.argv.slice(2)
const label = args.find((a) => !a.startsWith("--"))
const wantSnapshot = args.includes("--snapshot")
if (!label || !/^[a-z0-9-]+$/.test(label)) {
  console.error("Usage: node scripts/ops/backup-production.mjs <label: a-z 0-9 -> [--snapshot]")
  process.exit(2)
}

const day = new Date().toISOString().slice(0, 10)
const dir = path.join(os.homedir(), "thegrid-backups", `${day}-${label}`)
if (fs.existsSync(dir) && fs.readdirSync(dir).length) {
  console.error(`Refusing to overwrite ${dir}; pick another label.`)
  process.exit(2)
}
fs.mkdirSync(dir, { recursive: true })
const manifest = { label, takenAt: new Date().toISOString(), dir, railway: ids }

async function railwayApi(query, variables) {
  const config = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".railway", "config.json"), "utf8"))
  const token = config.user?.accessToken ?? config.user?.token
  if (!token) throw new Error("Railway CLI is not logged in (railway login).")
  const res = await fetch("https://backboard.railway.com/graphql/v2", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  })
  const body = await res.json()
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "))
  return body.data
}

async function railwaySnapshot() {
  const name = `${day}-${label}`
  const { volumeInstanceBackupCreate: started } = await railwayApi(
    "mutation($v:String!,$n:String){ volumeInstanceBackupCreate(volumeInstanceId:$v, name:$n){ workflowId } }",
    { v: ids.volumeInstance, n: name },
  )
  // The backup runs as a Railway workflow; wait (up to 3 minutes) for it to be listed.
  let found = null
  for (let i = 0; i < 36 && !found; i++) {
    const { volumeInstanceBackupList: list } = await railwayApi(
      "query($v:String!){ volumeInstanceBackupList(volumeInstanceId:$v){ id name createdAt expiresAt usedMB } }",
      { v: ids.volumeInstance },
    )
    found = list.find((b) => b.name === name) ?? null
    if (!found) await new Promise((r) => setTimeout(r, 5000))
  }
  manifest.railwaySnapshot = found ?? { requested: name, workflowId: started?.workflowId, listed: false }
  console.log("[backup] Railway volume snapshot:", JSON.stringify(manifest.railwaySnapshot))
}

if (wantSnapshot) {
  // Native volume backups need a Railway Pro workspace. Without one, say so and carry on:
  // the off-Railway copy below is the backup either way.
  await railwaySnapshot().catch((err) => {
    manifest.railwaySnapshot = { failed: String(err.message ?? err) }
    console.warn("[backup] Railway volume snapshot not taken:", manifest.railwaySnapshot.failed)
  })
}

// Runs inside the container: consistent online backup to /tmp, then tar the raw files and it.
const remoteJs = `
const D=require('/app/node_modules/better-sqlite3');
const db=new D('/data/thegrid.db',{readonly:true,fileMustExist:true});
db.backup('/tmp/thegrid-snapshot.db').then(()=>{
  const s=new D('/tmp/thegrid-snapshot.db',{readonly:true});
  console.error('[remote] snapshot integrity: '+s.pragma('integrity_check',{simple:true}));
  process.exit(0)
}).catch(e=>{console.error(e);process.exit(1)});`
const remote = [
  `echo ${Buffer.from(remoteJs).toString("base64")} | base64 -d > /tmp/thegrid-backup.js`,
  "node /tmp/thegrid-backup.js 1>&2",
  "cd /",
  // The key files only exist once a feature made them (Garmin connected, an Apple sign-in linked).
  "tar czf - data/thegrid.db data/thegrid.db-wal data/thegrid.db-shm tmp/thegrid-snapshot.db $(ls data/.env.*-key 2>/dev/null) | base64 -w0",
  "echo",
  "rm -f /tmp/thegrid-backup.js /tmp/thegrid-snapshot.db",
].join(" && ")

/**
 * The CLI binary itself, never through a shell: the remote command carries pipes and && that a
 * local shell (cmd.exe for the npm .cmd shim) would run here instead of in the container.
 */
function railwayBin() {
  if (process.env.RAILWAY_BIN) return process.env.RAILWAY_BIN
  if (process.platform === "win32") {
    const exe = path.join(path.dirname(process.execPath), "node_modules", "@railway", "cli", "bin", "railway.exe")
    if (fs.existsSync(exe)) return exe
  }
  return "railway"
}

const b64 = await new Promise((resolve, reject) => {
  const child = spawn(
    railwayBin(),
    ["ssh", "-p", ids.project, "-s", ids.service, "-e", ids.environment, "--", remote],
    { stdio: ["ignore", "pipe", "pipe"] },
  )
  let out = ""
  child.stdout.on("data", (c) => (out += c))
  child.stderr.on("data", (c) => process.stderr.write(c))
  child.on("error", reject)
  child.on("exit", (code) => (code === 0 ? resolve(out) : reject(new Error(`railway ssh exited ${code}`))))
})
const payload = b64
  .split(/\r?\n/)
  .filter((l) => l && !l.startsWith("Using SSH"))
  .join("")
const bundle = path.join(dir, "bundle.tgz")
fs.writeFileSync(bundle, Buffer.from(payload, "base64"))
execFileSync("tar", ["xzf", "bundle.tgz"], { cwd: dir })
for (const f of ["thegrid.db", "thegrid.db-wal", "thegrid.db-shm"]) {
  if (fs.existsSync(path.join(dir, "data", f))) fs.renameSync(path.join(dir, "data", f), path.join(dir, f))
}
fs.renameSync(path.join(dir, "tmp", "thegrid-snapshot.db"), path.join(dir, "thegrid-snapshot.db"))
// Key files go to keys/, kept apart from the database copies; the manifest names them, never their contents.
const keyFiles = fs.readdirSync(path.join(dir, "data")).filter((f) => /^\.env\..+-key$/.test(f))
if (keyFiles.length) {
  fs.mkdirSync(path.join(dir, "keys"), { mode: 0o700 })
  for (const f of keyFiles) fs.renameSync(path.join(dir, "data", f), path.join(dir, "keys", f))
}
manifest.keyFiles = keyFiles.map((f) => ({ name: f, bytes: fs.statSync(path.join(dir, "keys", f)).size }))
fs.rmdirSync(path.join(dir, "data"))
fs.rmdirSync(path.join(dir, "tmp"))

/** Opens a scratch copy (opening can checkpoint the WAL, so never the backup itself). */
function inspect(files) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "thegrid-verify-"))
  try {
    for (const f of files) {
      if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(scratch, f.replace("thegrid-snapshot", "thegrid")))
    }
    const db = new Database(path.join(scratch, "thegrid.db"), { readonly: true })
    const integrity = db.pragma("integrity_check", { simple: true })
    const tables = db
      .prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name")
      .all()
      .map((r) => r.name)
    const counts = Object.fromEntries(tables.map((t) => [t, db.prepare(`select count(*) c from "${t}"`).get().c]))
    db.close()
    return { integrity, tables: tables.length, counts }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true })
  }
}

const raw = inspect(["thegrid.db", "thegrid.db-wal", "thegrid.db-shm"])
const snap = inspect(["thegrid-snapshot.db"])
const differing = Object.keys({ ...raw.counts, ...snap.counts }).filter((t) => raw.counts[t] !== snap.counts[t])
manifest.raw = raw
manifest.snapshot = snap
manifest.countsAgree = differing.length === 0
manifest.differing = differing
fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2))

console.log(`[backup] ${dir}`)
console.log(`[backup] raw files: integrity ${raw.integrity}, ${raw.tables} tables, ${raw.counts.User ?? "?"} profiles`)
console.log(`[backup] snapshot:  integrity ${snap.integrity}, ${snap.tables} tables, ${snap.counts.User ?? "?"} profiles`)
console.log(
  differing.length
    ? `[backup] row counts differ in ${differing.join(", ")} (writes landed while copying; the snapshot is the consistent one)`
    : "[backup] row counts agree in every table",
)
if (raw.integrity !== "ok" || snap.integrity !== "ok") process.exit(1)

