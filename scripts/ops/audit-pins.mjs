#!/usr/bin/env node
/**
 * Which crew profiles can't claim with their PIN, checked offline against a backup copy:
 *
 *   node scripts/ops/audit-pins.mjs <path to a backup thegrid.db>
 *
 * Claiming an existing profile asks for its PIN again. A blank PIN proves nothing, and an
 * obvious one (1234, 0000, 1212, a straight run…) is the first thing anyone would try, so those
 * profiles get a personal claim code from Carlos instead. Prints profile names and a verdict
 * only, never which PIN matched. Read-only: works on a scratch copy of the file it's given.
 */
import { createRequire } from "node:module"
import { scryptSync, timingSafeEqual } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const require = createRequire(import.meta.url)
const Database = require("better-sqlite3")

const source = process.argv[2]
if (!source || !fs.existsSync(source)) {
  console.error("Usage: node scripts/ops/audit-pins.mjs <path to a backup thegrid.db>")
  process.exit(2)
}

/** PINs are 4–8 digits (POST /api/users). The guesses anyone tries first. */
function weakPins() {
  const pins = new Set(["1212", "1122", "2580", "0852", "6969", "1004", "2468", "1357", "1313", "4321", "123123", "112233", "121212", "654321", "696969", "102030"])
  for (let len = 4; len <= 8; len++) {
    for (let d = 0; d <= 9; d++) pins.add(String(d).repeat(len))
    for (let start = 0; start + len <= 10; start++) {
      const up = Array.from({ length: len }, (_, i) => String(start + i)).join("")
      pins.add(up)
      pins.add([...up].reverse().join(""))
    }
  }
  pins.add("1234567890".slice(0, 8))
  for (let y = 1960; y <= 2026; y++) pins.add(String(y))
  return [...pins].filter((p) => /^\d{4,8}$/.test(p))
}

// Same scheme as src/lib/pin-hash.ts: scrypt$<hex salt>$<hex key>, Node's default cost.
function matches(pin, stored) {
  const parts = stored.split("$")
  if (parts.length !== 3 || parts[0] !== "scrypt") return false
  const expected = Buffer.from(parts[2], "hex")
  const derived = scryptSync(pin, parts[1], expected.length)
  return expected.length === derived.length && timingSafeEqual(derived, expected)
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "thegrid-pins-"))
try {
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(source + suffix)) fs.copyFileSync(source + suffix, path.join(scratch, "thegrid.db" + suffix))
  }
  const db = new Database(path.join(scratch, "thegrid.db"), { readonly: true })
  const users = db.prepare("select id, name, pinHash from User order by createdAt, id").all()
  db.close()
  const candidates = weakPins()
  const rows = users.map((u) => {
    if (!u.pinHash) return { name: u.name, verdict: "blank PIN → claim code" }
    if (!u.pinHash.startsWith("scrypt$")) return { name: u.name, verdict: "unreadable PIN hash → claim code" }
    const weak = candidates.some((pin) => matches(pin, u.pinHash))
    return { name: u.name, verdict: weak ? "obvious PIN → claim code" : "ok, can claim with PIN" }
  })
  for (const r of rows) console.log(`${r.name.padEnd(20)} ${r.verdict}`)
  const codes = rows.filter((r) => !r.verdict.startsWith("ok")).length
  console.log(`\n${rows.length} profiles; ${codes} need a claim code, ${rows.length - codes} can claim with their PIN.`)
} finally {
  fs.rmSync(scratch, { recursive: true, force: true })
}
