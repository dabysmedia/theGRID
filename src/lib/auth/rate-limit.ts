import "server-only"

import { prisma } from "@/lib/prisma"
import { applyHit, isBlocked, type RateRule, type RateVerdict } from "@/lib/auth/rate-rules"

export { RATE_RULES, type RateRule, type RateVerdict } from "@/lib/auth/rate-rules"

/**
 * Database-backed fixed windows (model RateLimit), so a restart or redeploy never hands an
 * attacker a fresh set of tries. SQLite runs one writer at a time; two requests landing in
 * the same instant can still both read the old count, which at worst lets one extra try
 * through. That is fine for these limits.
 */

/** Counts one attempt against `key` and says whether it may go ahead. */
export async function rateLimitHit(key: string, rule: RateRule, now = new Date()): Promise<RateVerdict> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.rateLimit.findUnique({ where: { key } })
    const { state, verdict } = applyHit(row, now, rule)
    await tx.rateLimit.upsert({
      where: { key },
      create: { key, count: state.count, windowStartsAt: state.windowStartsAt },
      update: { count: state.count, windowStartsAt: state.windowStartsAt },
    })
    return verdict
  })
}

/** Whether `key` is over its limit right now, without counting an attempt (e.g. before a login). */
export async function rateLimitPeek(key: string, rule: RateRule, now = new Date()): Promise<RateVerdict> {
  const row = await prisma.rateLimit.findUnique({ where: { key } })
  return isBlocked(row, now, rule)
}

/** Clears a key, e.g. a successful login wipes that email's failure count. */
export async function rateLimitReset(key: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key } })
}

/** Drops counters nobody has touched for a day; every window here is shorter than that. */
export async function purgeStaleRateLimits(now = new Date()): Promise<number> {
  const { count } = await prisma.rateLimit.deleteMany({
    where: { updatedAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
  })
  return count
}
