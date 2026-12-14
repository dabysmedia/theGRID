/**
 * Pure fixed-window arithmetic behind src/lib/auth/rate-limit.ts, and the limits themselves.
 * Kept free of the database so the rules are unit-tested directly.
 */

export type RateRule = { limit: number; windowMs: number }

export type RateState = { count: number; windowStartsAt: Date }

export type RateVerdict = {
  allowed: boolean
  /** Attempts left in this window after this one. */
  remaining: number
  /** When blocked: how long until the window ends. 0 when allowed. */
  retryAfterMs: number
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/**
 * The limits from the approved design. Keys are built by the caller, e.g.
 * `login:email:${email}` or `login:ip:${ip}`.
 */
export const RATE_RULES = {
  /** Failed logins per email. Per-email so one person's typos don't block others. */
  loginEmail: { limit: 10, windowMs: 15 * MINUTE },
  /** Failed logins per IP, across emails (credential stuffing). */
  loginIp: { limit: 30, windowMs: 15 * MINUTE },
  /** Sign-up attempts per IP. */
  signupIp: { limit: 5, windowMs: HOUR },
  /** Code emails per address (sign-up, verify, reset). Also keeps mail volume inside Resend's free tier. */
  codeEmail: { limit: 3, windowMs: HOUR },
  /** Code emails per IP. */
  codeIp: { limit: 10, windowMs: HOUR },
  /** Legacy PIN unlocks per IP during the transition, on top of the per-profile lockout. */
  pinUnlockIp: { limit: 30, windowMs: 15 * MINUTE },
} as const satisfies Record<string, RateRule>

function current(row: RateState | null, now: Date, rule: RateRule): RateState | null {
  if (!row) return null
  const age = now.getTime() - row.windowStartsAt.getTime()
  // A window start in the future means a bad clock or row: treat it as expired.
  if (age < 0 || age >= rule.windowMs) return null
  return row
}

function retryAfter(state: RateState, now: Date, rule: RateRule): number {
  return Math.max(0, state.windowStartsAt.getTime() + rule.windowMs - now.getTime())
}

/** Counts one attempt. The attempt that would exceed the limit is refused and not counted twice. */
export function applyHit(
  row: RateState | null,
  now: Date,
  rule: RateRule,
): { state: RateState; verdict: RateVerdict } {
  const live = current(row, now, rule)
  if (!live) {
    return {
      state: { count: 1, windowStartsAt: now },
      verdict: { allowed: true, remaining: Math.max(0, rule.limit - 1), retryAfterMs: 0 },
    }
  }
  if (live.count >= rule.limit) {
    return {
      state: live,
      verdict: { allowed: false, remaining: 0, retryAfterMs: retryAfter(live, now, rule) },
    }
  }
  const count = live.count + 1
  return {
    state: { count, windowStartsAt: live.windowStartsAt },
    verdict: { allowed: true, remaining: Math.max(0, rule.limit - count), retryAfterMs: 0 },
  }
}

/** Whether the next attempt would be refused, without counting one. */
export function isBlocked(row: RateState | null, now: Date, rule: RateRule): RateVerdict {
  const live = current(row, now, rule)
  if (!live) return { allowed: true, remaining: rule.limit, retryAfterMs: 0 }
  if (live.count >= rule.limit) {
    return { allowed: false, remaining: 0, retryAfterMs: retryAfter(live, now, rule) }
  }
  return { allowed: true, remaining: rule.limit - live.count, retryAfterMs: 0 }
}
