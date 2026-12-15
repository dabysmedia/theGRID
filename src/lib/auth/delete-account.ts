import "server-only"

import fs from "node:fs"
import { prisma } from "@/lib/prisma"
import { verifyPassword } from "@/lib/auth/password"
import { verifyPin } from "@/lib/pin-hash"
import { AuthError } from "@/lib/auth/request"
import { RATE_RULES, rateLimitHit } from "@/lib/auth/rate-limit"
import { accountDeletedEmail } from "@/lib/auth/emails"
import { sendMail } from "@/lib/mail/send"
import { removeMember } from "@/lib/communities/manage"
import { removeCommunityImageFile } from "@/lib/communities/images"
import { getJournalUploadDir, resolveUploadFilePath } from "@/lib/uploads-path"
import { safeJournalStoragePath } from "@/lib/journal-photo"
import { getCoachUploadDirForUser } from "@/lib/coach/uploads"
import { getFoodUploadDirForUser } from "@/lib/calories/food-uploads"
import { confirmAppleForDeletion, revokeAppleForUser } from "@/lib/auth/apple-accounts"

/**
 * Deletes a profile and everything it owns, at once and for good (App Review 5.1.1(v)).
 *
 * Most user-owned tables are set to keep their rows with userId NULL when a profile goes, so
 * deleting only the User row would leave the data behind with no owner. Instead every table
 * with a userId column is cleared explicitly, in one transaction; tables without one (habit
 * completions, recipe ingredients, long-goal entries) cascade from their parents. The table
 * list is read from the database itself, so a table added later is covered without edits.
 */

/** Uploaded files referenced from a profile's rows, by public URL. */
const UPLOAD_URL = /\/uploads\/(avatars|routine-covers|recipes|journal)\/([A-Za-z0-9._-]+)/g

async function userTables(): Promise<string[]> {
  const tables = await prisma.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%'",
  )
  const out: string[] = []
  for (const { name } of tables) {
    if (name === "User") continue
    const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("${name.replace(/"/g, "")}")`)
    if (cols.some((c) => c.name === "userId")) out.push(name)
  }
  return out
}

type DeleteInput = { password?: unknown; pin?: unknown; identityToken?: unknown; nonce?: unknown }

async function reauthenticate(userId: string, input: DeleteInput) {
  await rateLimitHit(`delete:user:${userId}`, RATE_RULES.loginEmail).then((v) => {
    if (!v.allowed) throw new AuthError("Too many attempts. Try again later.", 429, "rate-limited", v.retryAfterMs)
  })
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { pinHash: true, account: { select: { email: true, passwordHash: true, appleSub: true } } },
  })
  if (!user) throw new AuthError("Profile not found.", 404, "not-found")
  if (user.account?.passwordHash) {
    const password = typeof input.password === "string" ? input.password : ""
    if (!(await verifyPassword(password, user.account.passwordHash)).ok) {
      throw new AuthError("Your password is wrong.", 403, "wrong-password")
    }
  } else if (user.account?.appleSub) {
    // Apple-only accounts confirm with a fresh Apple sign-in, same Apple ID.
    if (!input.identityToken) throw new AuthError("Sign in with Apple again to delete this account.", 400, "reauth-apple")
    await confirmAppleForDeletion(user.account.appleSub, { identityToken: input.identityToken, nonce: input.nonce })
  } else if (user.account) {
    throw new AuthError("Sign in again to delete this account.", 400, "reauth")
  } else {
    // A profile nobody has claimed yet: its PIN, the only thing it has.
    const pin = typeof input.pin === "string" ? input.pin : ""
    if (user.pinHash && !verifyPin(pin, user.pinHash)) throw new AuthError("Wrong PIN.", 403, "wrong-pin")
  }
  return { email: user.account?.email ?? null }
}

function unlinkQuietly(file: string | null | undefined) {
  if (!file) return
  try {
    fs.rmSync(file, { force: true })
  } catch (err) {
    console.error("[delete-account] could not remove", file, err)
  }
}

export async function deleteAccount(userId: string, input: DeleteInput) {
  const { email } = await reauthenticate(userId, input)

  // 0. Apple: revoke the token first, while the account row still holds it (App Review 5.1.1(v)).
  await revokeAppleForUser(userId)

  // 1. Communities: leaving hands organizer to the longest-standing member, and removes a
  //    community (and its image) that would be left empty.
  const memberships = await prisma.communityMember.findMany({ where: { userId }, select: { communityId: true } })
  for (const { communityId } of memberships) {
    const { deletedImageUrl } = await removeMember(userId, communityId, userId)
    removeCommunityImageFile(deletedImageUrl)
  }

  // 2. Note the files before their rows go.
  const tables = await userTables()
  const files = new Set<string>()
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true, coverUrl: true } })
  const texts: string[] = [user?.avatarUrl ?? "", user?.coverUrl ?? ""]
  for (const table of tables) {
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM "${table}" WHERE "userId" = ?`,
      userId,
    )
    for (const row of rows) for (const v of Object.values(row)) if (typeof v === "string" && v.includes("/uploads/")) texts.push(v)
  }
  for (const text of texts) {
    for (const [, segment, name] of text.matchAll(UPLOAD_URL)) {
      const file = resolveUploadFilePath(segment, name)
      if (file) files.add(file)
    }
  }
  const photos = await prisma.journalPhoto.findMany({ where: { userId }, select: { storageKey: true } })
  for (const { storageKey } of photos) {
    const file = safeJournalStoragePath(getJournalUploadDir(), storageKey)
    if (file) files.add(file)
  }

  // 3. Every row, in one go.
  await prisma.$transaction(async (tx) => {
    for (const table of tables) {
      await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "userId" = ?`, userId)
    }
    await tx.user.delete({ where: { id: userId } })
  })

  // 4. Files, after the rows are gone (a failure here leaves an orphan file, never orphan data).
  for (const file of files) unlinkQuietly(file)
  // Per-profile folders: coach attachments, and food/meal/recipe photos (uploads/food/<userId>/).
  for (const [label, dir] of [
    ["coach", getCoachUploadDirForUser(userId)],
    ["food", getFoodUploadDirForUser(userId)],
  ] as const) {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch (err) {
      console.error(`[delete-account] could not remove ${label} uploads`, err)
    }
  }
  if (email) await sendMail(await accountDeletedEmail(email))
  return { tables: tables.length, files: files.size }
}
