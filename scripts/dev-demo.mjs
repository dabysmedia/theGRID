#!/usr/bin/env node
/**
 * `npm run dev:demo` — the dev server against prisma/demo.db, filled with fake data.
 * Pass `--reset` to re-seed (fresh dates), or any `next dev` flag such as `-p 3100`.
 */
import { execSync, spawn } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import { DEMO_DB_PATH, seedDemoData } from "./seed-demo-data.mjs"

const args = process.argv.slice(2)
const reset = args.includes("--reset")
const nextArgs = args.filter((arg) => arg !== "--reset")

// DATABASE_PATH wins over DATABASE_URL in both the Prisma CLI config and the app.
process.env.DATABASE_PATH = DEMO_DB_PATH

const isNew = !fs.existsSync(DEMO_DB_PATH)
execSync("npx prisma generate && npx prisma db push", { stdio: "inherit" })
if (isNew || reset) seedDemoData()

const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next")
spawn(process.execPath, [nextBin, "dev", ...nextArgs], { stdio: "inherit" }).on("exit", (code) =>
  process.exit(code ?? 0),
)
