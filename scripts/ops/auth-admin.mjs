#!/usr/bin/env node
/**
 * Account admin for Carlos, run inside the production container (no admin web page, so nothing
 * new is exposed):
 *
 *   railway ssh -- node scripts/ops/auth-admin.mjs list
 *   railway ssh -- node scripts/ops/auth-admin.mjs claim-code "Marcel"
 *   railway ssh -- node scripts/ops/auth-admin.mjs unclaim "Marcel" --yes
 *
 * list        every profile: claimed or not, by which email, how and when; live claim codes.
 * claim-code  a personal claim code for one unclaimed profile (7 days, single use). Earlier
 *             codes for that profile stop working. The code is printed once; only a hash is kept.
 * unclaim     undoes a wrong claim: removes the account, signs the profile out everywhere and
 *             lets its PIN work again. Data is untouched.
 *
 * A profile can be named by id or by its exact display name (case-insensitive).
 * Locally, point it at a copy with DATABASE_PATH=<file>.
 */
import { createRequire } from "node:module"
import { randomUUID } from "node:crypto"
import { hashClaimCode, newClaimCode } from "./auth-codes.mjs"

const require = createRequire(import.meta.url)
const Database = require("better-sqlite3")

const CLAIM_CODE_DAYS = 7
const dbPath = process.env.DATABASE_PATH?.replace(/^file:/, "") || "/data/thegrid.db"
const [command, target, ...rest] = process.argv.slice(2)

/** Same text format Prisma writes for DateTime columns in this database. */
function sqlDate(date) {
  return date.toISOString().replace("Z", "+00:00")
}

function usage(code = 2) {
  console.error("Usage: node scripts/ops/auth-admin.mjs list | claim-code <profile> | unclaim <profile> --yes")
  process.exit(code)
}

const db = new Database(dbPath, { fileMustExist: true })
db.pragma("foreign_keys = ON")

function findProfile(name) {
  if (!name) usage()
  const rows = db
    .prepare("SELECT id, name FROM User WHERE id = ? OR lower(name) = lower(?)")
    .all(name, name)
  if (rows.length === 0) {
    console.error(`No profile called "${name}".`)
    process.exit(1)
  }
  if (rows.length > 1) {
    console.error(`"${name}" matches ${rows.length} profiles; use an id:`)
    for (const r of rows) console.error(`  ${r.id}  ${r.name}`)
    process.exit(1)
  }
  return rows[0]
}

function accountOf(userId) {
  return db.prepare("SELECT id, email, origin, claimedAt FROM Account WHERE userId = ?").get(userId)
}

if (command === "list") {
  const now = sqlDate(new Date())
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.pinHash = '' AS blankPin, a.email, a.origin, a.claimedAt,
         (SELECT count(*) FROM AuthCode c WHERE c.userId = u.id AND c.purpose = 'claim'
            AND c.consumedAt IS NULL AND c.expiresAt > ?) AS liveCodes
       FROM User u LEFT JOIN Account a ON a.userId = u.id ORDER BY u.createdAt, u.id`,
    )
    .all(now)
  for (const r of rows) {
    const status = r.email
      ? `claimed by ${r.email} (${r.origin}${r.claimedAt ? `, ${String(r.claimedAt).slice(0, 16)}` : ""})`
      : `not claimed${r.blankPin ? ", blank PIN" : ""}${r.liveCodes ? `, ${r.liveCodes} live claim code` : ""}`
    console.log(`${r.name.padEnd(20)} ${status}`)
  }
  const claimed = rows.filter((r) => r.email).length
  console.log(`\n${claimed} of ${rows.length} profiles claimed.`)
} else if (command === "claim-code") {
  const profile = findProfile(target)
  if (accountOf(profile.id)) {
    console.error(`${profile.name} is already claimed. Use "unclaim" first if that claim was wrong.`)
    process.exit(1)
  }
  const now = new Date()
  const code = newClaimCode()
  const expiresAt = new Date(now.getTime() + CLAIM_CODE_DAYS * 86_400_000)
  db.transaction(() => {
    db.prepare(
      "UPDATE AuthCode SET consumedAt = ? WHERE userId = ? AND purpose = 'claim' AND consumedAt IS NULL",
    ).run(sqlDate(now), profile.id)
    db.prepare(
      `INSERT INTO AuthCode (id, purpose, codeHash, email, userId, payloadJson, attempts, expiresAt, consumedAt, createdAt)
       VALUES (?, 'claim', ?, NULL, ?, '{}', 0, ?, NULL, ?)`,
    ).run(randomUUID(), hashClaimCode(code), profile.id, sqlDate(expiresAt), sqlDate(now))
  })()
  console.log(`Claim code for ${profile.name}: ${code}`)
  console.log(`Works once, until ${expiresAt.toISOString().slice(0, 10)}. Give it to them directly; it isn't stored.`)
} else if (command === "unclaim") {
  const profile = findProfile(target)
  const account = accountOf(profile.id)
  if (!account) {
    console.error(`${profile.name} isn't claimed.`)
    process.exit(1)
  }
  if (!rest.includes("--yes")) {
    console.error(`This removes ${account.email}'s account from ${profile.name} and signs them out everywhere.`)
    console.error("Their data stays. Run again with --yes to do it.")
    process.exit(1)
  }
  db.transaction(() => {
    db.prepare("DELETE FROM Account WHERE id = ?").run(account.id)
    db.prepare("DELETE FROM UserSession WHERE userId = ?").run(profile.id)
    db.prepare("DELETE FROM UserUnlockAttempt WHERE userId = ?").run(profile.id)
  })()
  console.log(`${profile.name} is unclaimed: ${account.email} removed, signed out everywhere, PIN works again.`)
} else {
  usage()
}
