import { afterAll, expect, it } from "vitest"

// Opt in with a freshly initialized scratch database, as for communities.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && AUTH_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.AUTH_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "stores accounts, codes and rate limits beside existing profiles without touching them",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { rateLimitHit, rateLimitPeek, rateLimitReset, purgeStaleRateLimits } = await import(
      "@/lib/auth/rate-limit"
    )
    const { createUserSession } = await import("@/lib/user-session")

    const stamp = Date.now().toString(36)
    const a = await prisma.user.create({ data: { name: `Auth A ${stamp}` } })
    const b = await prisma.user.create({ data: { name: `Auth B ${stamp}` } })

    // Sessions opened the old way get the legacy defaults.
    await createUserSession(a.id)
    const session = await prisma.userSession.findFirstOrThrow({ where: { userId: a.id } })
    expect(session).toMatchObject({ method: "pin", client: "web", lastUsedAt: null })

    // One account per profile; emails and Apple ids are unique; several Apple-only or
    // email-less accounts (NULLs) can coexist.
    await prisma.account.create({ data: { userId: a.id, email: `a-${stamp}@example.com` } })
    await expect(
      prisma.account.create({ data: { userId: a.id, email: `other-${stamp}@example.com` } }),
    ).rejects.toThrow()
    await expect(
      prisma.account.create({ data: { userId: b.id, email: `a-${stamp}@example.com` } }),
    ).rejects.toThrow()
    await prisma.account.create({ data: { userId: b.id, appleSub: `apple-${stamp}` } })
    expect(await prisma.account.count({ where: { userId: { in: [a.id, b.id] } } })).toBe(2)

    const code = await prisma.authCode.create({
      data: {
        purpose: "claim",
        codeHash: "x",
        userId: b.id,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    })
    expect(code).toMatchObject({ attempts: 0, consumedAt: null, payloadJson: "{}" })

    // Rate limits survive across calls and reset on demand.
    const key = `test:${stamp}`
    const rule = { limit: 2, windowMs: 60_000 }
    expect((await rateLimitHit(key, rule)).allowed).toBe(true)
    expect((await rateLimitHit(key, rule)).allowed).toBe(true)
    expect((await rateLimitHit(key, rule)).allowed).toBe(false)
    expect((await rateLimitPeek(key, rule)).allowed).toBe(false)
    await rateLimitReset(key)
    expect((await rateLimitPeek(key, rule)).allowed).toBe(true)
    expect(await purgeStaleRateLimits(new Date(Date.now() + 2 * 86_400_000))).toBeGreaterThanOrEqual(0)

    // Deleting a profile takes its account, codes and sessions with it.
    await prisma.user.delete({ where: { id: b.id } })
    expect(await prisma.account.count({ where: { userId: b.id } })).toBe(0)
    expect(await prisma.authCode.count({ where: { userId: b.id } })).toBe(0)
    await prisma.user.delete({ where: { id: a.id } })
    expect(await prisma.userSession.count({ where: { userId: a.id } })).toBe(0)
  },
)
