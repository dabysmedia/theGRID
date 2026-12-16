import "server-only"

import { randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { authFlags } from "@/lib/auth/flags"
import {
  burnHashTime,
  checkPasswordRules,
  hashPassword,
  verifyPassword,
  type PasswordRule,
} from "@/lib/auth/password"
import { RATE_RULES, rateLimitHit, rateLimitPeek, rateLimitReset, type RateRule } from "@/lib/auth/rate-limit"
import { AuthError, normalizeEmail } from "@/lib/auth/request"
import { hashClaimCode, hashEmailCode, isWeakPin, newEmailCode } from "@/lib/auth/codes"
import {
  alreadyHaveAccountEmail,
  codeEmail,
  passwordChangedEmail,
  welcomeEmail,
  type CodePurpose,
} from "@/lib/auth/emails"
import { sendMail } from "@/lib/mail/send"
import { verifyPin } from "@/lib/pin-hash"
import { revokeUserSessions } from "@/lib/user-session"
import { joinAutoJoinCommunities } from "@/lib/communities/scope"

/**
 * Account flows behind /api/auth/*. An account is how a person signs in; the profile (User)
 * keeps all the data, so nothing here moves data or changes ids.
 *
 * Rules that hold everywhere:
 * - Nothing tells a caller whether an email has an account. Sign-up and claim with a taken
 *   address answer exactly like a fresh one and mail that address a notice instead of a code;
 *   login says "email or password is wrong"; reset always says "if an account exists".
 * - No account exists until its email code is confirmed, so nobody can take someone else's email.
 * - Claiming signs the profile out everywhere; the device that claimed is signed back in.
 */

const MINUTE = 60_000
const EMAIL_CODE_TTL_MS = 15 * MINUTE
const EMAIL_CODE_TRIES = 5
const PIN_FAILURES_BEFORE_LOCK = 5
const PIN_LOCK_MS = 15 * MINUTE
const NAME_MAX = 40

/** Claim codes typed per IP per hour: plenty for the crew, nothing for a guesser (50-bit codes). */
const CLAIM_CODE_IP: RateRule = { limit: 10, windowMs: 60 * MINUTE }

function requireAccountLogin(): void {
  if (!authFlags().accountLogin) throw new AuthError("Accounts aren't available yet.", 404, "accounts-off")
}

function minutes(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / MINUTE))
  return m === 1 ? "a minute" : `${m} minutes`
}

async function limit(key: string, rule: RateRule): Promise<void> {
  const verdict = await rateLimitHit(key, rule)
  if (!verdict.allowed) {
    throw new AuthError(
      `Too many attempts. Try again in ${minutes(verdict.retryAfterMs)}.`,
      429,
      "rate-limited",
      verdict.retryAfterMs,
    )
  }
}

const RULE_MESSAGES: Record<PasswordRule, string> = {
  "too-short": "Use at least 8 characters.",
  "too-long": "Use 128 characters or fewer.",
  common: "That password is too common. Pick something less guessable.",
  "matches-identity": "Don't use your email or name as your password.",
}

function requireEmail(raw: unknown): string {
  const email = normalizeEmail(raw)
  if (!email) throw new AuthError("Enter a valid email address.", 400, "invalid-email")
  return email
}

function requirePasswordRules(password: string, identity: { email?: string; name?: string }): void {
  const broken = checkPasswordRules(password, identity)
  if (broken) throw new AuthError(RULE_MESSAGES[broken], 400, `password-${broken}`)
}

async function emailTaken(email: string): Promise<boolean> {
  return !!(await prisma.account.findUnique({ where: { email }, select: { id: true } }))
}

/**
 * Mails a fresh 6-digit code. Earlier unused codes for the same purpose and address stop
 * working, so only the newest code in someone's inbox counts.
 */
async function sendEmailCode(
  purpose: CodePurpose,
  email: string,
  payload: Record<string, unknown>,
  userId: string | null,
  ip: string,
): Promise<void> {
  await limit(`code:email:${email}`, RATE_RULES.codeEmail)
  await limit(`code:ip:${ip}`, RATE_RULES.codeIp)
  const now = new Date()
  await prisma.authCode.updateMany({
    where: { purpose, email, consumedAt: null },
    data: { consumedAt: now },
  })
  const id = randomUUID()
  const code = newEmailCode()
  await prisma.authCode.create({
    data: {
      id,
      purpose,
      email,
      userId,
      codeHash: hashEmailCode(id, code),
      payloadJson: JSON.stringify(payload),
      expiresAt: new Date(now.getTime() + EMAIL_CODE_TTL_MS),
    },
  })
  await sendMail(await codeEmail(purpose, email, code))
}

/** For a taken address: same limits as a real code (no timing or count tells), a notice instead. */
async function sendAlreadyHaveAccount(email: string, ip: string): Promise<void> {
  await limit(`code:email:${email}`, RATE_RULES.codeEmail)
  await limit(`code:ip:${ip}`, RATE_RULES.codeIp)
  await sendMail(await alreadyHaveAccountEmail(email))
}

/**
 * Checks a profile's PIN with the same per-profile lockout as the picker's unlock
 * (5 wrong → 15 minutes), so the claim screen is no easier to guess on than the picker.
 */
async function checkProfilePin(userId: string, pin: string, pinHash: string): Promise<boolean> {
  const attempt = await prisma.userUnlockAttempt.findUnique({ where: { userId } })
  if (attempt?.blockedUntil && attempt.blockedUntil > new Date()) {
    throw new AuthError(
      `Too many wrong PINs. Try again in ${minutes(attempt.blockedUntil.getTime() - Date.now())}.`,
      429,
      "rate-limited",
      attempt.blockedUntil.getTime() - Date.now(),
    )
  }
  if (verifyPin(pin, pinHash)) {
    await prisma.userUnlockAttempt.deleteMany({ where: { userId } })
    return true
  }
  const failedCount = (attempt?.failedCount ?? 0) + 1
  const blockedUntil = failedCount >= PIN_FAILURES_BEFORE_LOCK ? new Date(Date.now() + PIN_LOCK_MS) : null
  await prisma.userUnlockAttempt.upsert({
    where: { userId },
    create: { userId, failedCount, blockedUntil },
    update: { failedCount, blockedUntil },
  })
  return false
}

// ---------------------------------------------------------------------------------------------
// Sign-in

export async function loginWithPassword(input: { email: unknown; password: unknown; ip: string }): Promise<string> {
  requireAccountLogin()
  const password = typeof input.password === "string" ? input.password : ""
  const email = normalizeEmail(input.email)
  const emailKey = `login:email:${email ?? "invalid"}`
  const ipKey = `login:ip:${input.ip}`
  for (const [key, rule] of [
    [emailKey, RATE_RULES.loginEmail],
    [ipKey, RATE_RULES.loginIp],
  ] as const) {
    const verdict = await rateLimitPeek(key, rule)
    if (!verdict.allowed) {
      throw new AuthError(
        `Too many attempts. Try again in ${minutes(verdict.retryAfterMs)}.`,
        429,
        "rate-limited",
        verdict.retryAfterMs,
      )
    }
  }
  const account = email
    ? await prisma.account.findUnique({ where: { email }, select: { id: true, userId: true, passwordHash: true } })
    : null
  const check = account?.passwordHash
    ? await verifyPassword(password, account.passwordHash)
    : (await burnHashTime(password), { ok: false, needsRehash: false })
  if (!account || !check.ok) {
    await rateLimitHit(emailKey, RATE_RULES.loginEmail)
    await rateLimitHit(ipKey, RATE_RULES.loginIp)
    throw new AuthError("Email or password is wrong.", 401, "wrong-credentials")
  }
  await rateLimitReset(emailKey)
  if (check.needsRehash) {
    await prisma.account.update({ where: { id: account.id }, data: { passwordHash: await hashPassword(password) } })
  }
  return account.userId
}

// ---------------------------------------------------------------------------------------------
// Claiming an existing (crew) profile

/** Claim from a signed-in session: re-enter the PIN, choose email + password, confirm the emailed code. */
export async function startClaimWithPin(input: {
  userId: string
  pin: unknown
  email: unknown
  password: unknown
  ip: string
}): Promise<void> {
  requireAccountLogin()
  const profile = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true, name: true, pinHash: true, account: { select: { id: true } } },
  })
  if (!profile) throw new AuthError("Profile not found.", 404, "not-found")
  if (profile.account) throw new AuthError("This profile already has an account.", 409, "already-claimed")
  const pin = typeof input.pin === "string" ? input.pin.trim() : ""
  if (!profile.pinHash) {
    throw new AuthError("This profile has no PIN to check. Ask Carlos for a claim code.", 403, "needs-claim-code")
  }
  if (!(await checkProfilePin(profile.id, pin, profile.pinHash))) {
    throw new AuthError("Wrong PIN.", 403, "wrong-pin")
  }
  if (isWeakPin(pin)) {
    throw new AuthError(
      "This PIN is too easy to guess to prove it's you. Ask Carlos for a claim code.",
      403,
      "needs-claim-code",
    )
  }
  const email = requireEmail(input.email)
  const password = typeof input.password === "string" ? input.password : ""
  requirePasswordRules(password, { email, name: profile.name })
  if (await emailTaken(email)) return sendAlreadyHaveAccount(email, input.ip)
  await sendEmailCode(
    "claim-email",
    email,
    { userId: profile.id, passwordHash: await hashPassword(password), via: "pin" },
    profile.id,
    input.ip,
  )
}

/** The exceptions: a personal claim code from Carlos instead of a session + PIN. */
export async function startClaimWithCode(input: {
  claimCode: unknown
  email: unknown
  password: unknown
  ip: string
}): Promise<{ name: string }> {
  requireAccountLogin()
  await limit(`claim-code:ip:${input.ip}`, CLAIM_CODE_IP)
  const row = await liveClaimCode(input.claimCode)
  const email = requireEmail(input.email)
  const password = typeof input.password === "string" ? input.password : ""
  requirePasswordRules(password, { email, name: row.user.name })
  if (await emailTaken(email)) {
    await sendAlreadyHaveAccount(email, input.ip)
    return { name: row.user.name }
  }
  // The claim code itself is spent only when the emailed code is confirmed, so a mistyped
  // email doesn't burn it.
  await sendEmailCode(
    "claim-email",
    email,
    { userId: row.userId, passwordHash: await hashPassword(password), via: "code", claimCodeId: row.id },
    row.userId,
    input.ip,
  )
  return { name: row.user.name }
}

async function liveClaimCode(raw: unknown) {
  const row = await prisma.authCode.findFirst({
    where: { purpose: "claim", codeHash: hashClaimCode(raw), consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userId: true, user: { select: { name: true, account: { select: { id: true } } } } },
  })
  if (!row?.userId || !row.user || row.user.account) {
    throw new AuthError("That claim code isn't valid. Ask Carlos for a new one.", 400, "invalid-claim-code")
  }
  return { id: row.id, userId: row.userId, user: row.user }
}

// ---------------------------------------------------------------------------------------------
// Sign-up (opens with PUBLIC_SIGNUP)

export async function startSignup(input: { name: unknown; email: unknown; password: unknown; ip: string }): Promise<void> {
  requireAccountLogin()
  if (!authFlags().publicSignup) throw new AuthError("Sign-up isn't open yet.", 404, "signup-off")
  await limit(`signup:ip:${input.ip}`, RATE_RULES.signupIp)
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : ""
  if (!name) throw new AuthError("Enter your name.", 400, "invalid-name")
  if (name.length > NAME_MAX) throw new AuthError(`Keep your name to ${NAME_MAX} characters.`, 400, "invalid-name")
  const email = requireEmail(input.email)
  const password = typeof input.password === "string" ? input.password : ""
  requirePasswordRules(password, { email, name })
  if (await emailTaken(email)) return sendAlreadyHaveAccount(email, input.ip)
  await sendEmailCode("signup", email, { name, passwordHash: await hashPassword(password) }, null, input.ip)
}

// ---------------------------------------------------------------------------------------------
// Confirming an emailed code (finishes sign-up or a claim)

async function takeEmailCode(purposes: CodePurpose[], email: string, code: unknown) {
  const row = await prisma.authCode.findFirst({
    where: { purpose: { in: purposes }, email, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  })
  if (!row || row.attempts >= EMAIL_CODE_TRIES) {
    throw new AuthError("That code has expired. Ask for a new one.", 400, "code-expired")
  }
  if (hashEmailCode(row.id, code) !== row.codeHash) {
    await prisma.authCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } })
    const left = EMAIL_CODE_TRIES - row.attempts - 1
    throw new AuthError(
      left > 0 ? "That code isn't right. Check the latest email." : "That code has expired. Ask for a new one.",
      400,
      left > 0 ? "wrong-code" : "code-expired",
    )
  }
  // Spend it atomically: a second request with the same code finds it already used.
  const { count } = await prisma.authCode.updateMany({
    where: { id: row.id, consumedAt: null },
    data: { consumedAt: new Date() },
  })
  if (count !== 1) throw new AuthError("That code has expired. Ask for a new one.", 400, "code-expired")
  return row
}

const AVATAR_COLORS = [
  "#3b82f6", "#ef4444", "#22c55e", "#a855f7", "#f59e0b",
  "#ec4899", "#6366f1", "#14b8a6", "#f97316", "#06b6d4",
]

/** Confirms a sign-up or claim code. Returns the profile to sign in. */
export async function confirmEmailCode(input: { email: unknown; code: unknown }): Promise<{ userId: string; created: boolean }> {
  requireAccountLogin()
  const email = requireEmail(input.email)
  const row = await takeEmailCode(["signup", "claim-email"], email, input.code)
  const payload = JSON.parse(row.payloadJson) as {
    name?: string
    passwordHash?: string
    userId?: string
    via?: "pin" | "code"
    claimCodeId?: string
  }
  if (!payload.passwordHash) throw new AuthError("That code has expired. Ask for a new one.", 400, "code-expired")
  const now = new Date()

  if (row.purpose === "signup") {
    if (!authFlags().publicSignup) throw new AuthError("Sign-up isn't open yet.", 404, "signup-off")
    const name = payload.name ?? ""
    const userId = await prisma.$transaction(async (tx) => {
      if (await tx.account.findUnique({ where: { email }, select: { id: true } })) {
        throw new AuthError("This email already has an account. Sign in instead.", 409, "email-taken")
      }
      const count = await tx.user.count()
      const user = await tx.user.create({
        data: { name, pinHash: "", avatarColor: AVATAR_COLORS[count % AVATAR_COLORS.length] },
        select: { id: true },
      })
      await tx.account.create({
        data: { userId: user.id, email, emailVerifiedAt: now, passwordHash: payload.passwordHash, origin: "signup" },
      })
      return user.id
    })
    await joinAutoJoinCommunities(userId).catch((err) =>
      console.error("[auth signup] could not join auto-join communities", err),
    )
    // The account exists either way; a mail hiccup must not turn a finished sign-up into an error.
    await welcomeEmail(email)
      .then(sendMail)
      .catch((err) => console.error("[auth signup] could not send the welcome email", err))
    return { userId, created: true }
  }

  // claim-email
  const userId = payload.userId ?? row.userId
  if (!userId) throw new AuthError("That code has expired. Ask for a new one.", 400, "code-expired")
  await prisma.$transaction(async (tx) => {
    const profile = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, account: { select: { id: true } } },
    })
    if (!profile) throw new AuthError("Profile not found.", 404, "not-found")
    if (profile.account) throw new AuthError("This profile already has an account.", 409, "already-claimed")
    if (await tx.account.findUnique({ where: { email }, select: { id: true } })) {
      throw new AuthError("This email already has an account. Sign in instead.", 409, "email-taken")
    }
    if (payload.via === "code") {
      const spent = await tx.authCode.updateMany({
        where: { id: payload.claimCodeId, purpose: "claim", userId, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      })
      if (spent.count !== 1) {
        throw new AuthError("That claim code isn't valid. Ask Carlos for a new one.", 400, "invalid-claim-code")
      }
    }
    await tx.account.create({
      data: {
        userId,
        email,
        emailVerifiedAt: now,
        passwordHash: payload.passwordHash,
        origin: payload.via === "code" ? "claim-code" : "claim-pin",
        claimedAt: now,
      },
    })
    // Other claim codes for this profile are moot now.
    await tx.authCode.updateMany({ where: { purpose: "claim", userId, consumedAt: null }, data: { consumedAt: now } })
  })
  // Every device that was in with the PIN is signed out; the caller signs this one back in.
  await revokeUserSessions(userId)
  await prisma.userUnlockAttempt.deleteMany({ where: { userId } })
  return { userId, created: false }
}

// ---------------------------------------------------------------------------------------------
// Passwords

export async function forgotPassword(input: { email: unknown; ip: string }): Promise<void> {
  requireAccountLogin()
  const email = requireEmail(input.email)
  const account = await prisma.account.findUnique({ where: { email }, select: { userId: true } })
  if (!account) {
    // Same limits as a real request, so a count of refusals can't reveal anything either.
    await limit(`code:email:${email}`, RATE_RULES.codeEmail)
    await limit(`code:ip:${input.ip}`, RATE_RULES.codeIp)
    return
  }
  await sendEmailCode("reset-password", email, {}, account.userId, input.ip)
}

export async function resetPassword(input: { email: unknown; code: unknown; password: unknown }): Promise<string> {
  requireAccountLogin()
  const email = requireEmail(input.email)
  const password = typeof input.password === "string" ? input.password : ""
  const account = await prisma.account.findUnique({
    where: { email },
    select: { id: true, userId: true, user: { select: { name: true } } },
  })
  requirePasswordRules(password, { email, name: account?.user.name })
  const row = await takeEmailCode(["reset-password"], email, input.code)
  if (!account || row.userId !== account.userId) {
    throw new AuthError("That code has expired. Ask for a new one.", 400, "code-expired")
  }
  await prisma.account.update({
    where: { id: account.id },
    data: { passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
  })
  await revokeUserSessions(account.userId)
  await rateLimitReset(`login:email:${email}`)
  await sendMail(await passwordChangedEmail(email))
  return account.userId
}

export async function changePassword(input: {
  userId: string
  keepSessionId: string
  currentPassword: unknown
  password: unknown
}): Promise<void> {
  requireAccountLogin()
  const account = await prisma.account.findUnique({
    where: { userId: input.userId },
    select: { id: true, email: true, passwordHash: true, user: { select: { name: true } } },
  })
  if (!account?.passwordHash) throw new AuthError("This profile has no password yet.", 400, "no-password")
  await limit(`password-change:user:${input.userId}`, RATE_RULES.loginEmail)
  const current = typeof input.currentPassword === "string" ? input.currentPassword : ""
  if (!(await verifyPassword(current, account.passwordHash)).ok) {
    throw new AuthError("Your current password is wrong.", 403, "wrong-password")
  }
  const password = typeof input.password === "string" ? input.password : ""
  requirePasswordRules(password, { email: account.email ?? undefined, name: account.user.name })
  await prisma.account.update({
    where: { id: account.id },
    data: { passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
  })
  await revokeUserSessions(input.userId, input.keepSessionId)
  if (account.email) await sendMail(await passwordChangedEmail(account.email))
}

// ---------------------------------------------------------------------------------------------
// What the signed-in client needs to know

export type AccountStatus = {
  flags: ReturnType<typeof authFlags>
  account: null | {
    email: string | null
    emailVerified: boolean
    hasPassword: boolean
    hasApple: boolean
    claimedAt: string | null
  }
  /** Show the "Secure your account" banner: accounts are on and this profile has none yet. */
  canClaim: boolean
  session: { method: string; client: string }
}

export async function accountStatus(userId: string, session: { method: string; client: string }): Promise<AccountStatus> {
  const flags = authFlags()
  const account = await prisma.account.findUnique({
    where: { userId },
    select: { email: true, emailVerifiedAt: true, passwordHash: true, appleSub: true, claimedAt: true },
  })
  return {
    flags,
    account: account
      ? {
          email: account.email,
          emailVerified: !!account.emailVerifiedAt,
          hasPassword: !!account.passwordHash,
          hasApple: !!account.appleSub,
          claimedAt: account.claimedAt?.toISOString() ?? null,
        }
      : null,
    canClaim: flags.accountLogin && !account,
    session,
  }
}
