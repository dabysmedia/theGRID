import { afterAll, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

// Opt in with a freshly initialized scratch database, as for auth-flows.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && AUTH_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.AUTH_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  vi.unstubAllEnvs()
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

type Handler = (req: NextRequest) => Promise<Response> | Response

it.skipIf(!enabled)(
  "hands the app's session from the old address to the new one, and to nobody else",
  { timeout: 60_000 },
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { hashPin } = await import("@/lib/pin-hash")
    const unlock = await import("@/app/api/users/unlock/route")
    const session = await import("@/app/api/users/session/route")
    const handover = await import("@/app/api/auth/handover/route")
    const accept = await import("@/app/api/auth/handover/accept/route")

    let ip = 0
    const call = async (
      handler: Handler,
      opts: { body?: unknown; cookie?: string; headers?: Record<string, string>; method?: string } = {},
    ) => {
      const headers = new Headers({ "content-type": "application/json", ...opts.headers })
      if (opts.cookie) headers.set("cookie", opts.cookie)
      headers.set("x-forwarded-for", `10.9.0.${++ip % 250}`)
      const req = new NextRequest("http://localhost/api/x", {
        method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      })
      const res = await handler(req)
      const setCookie = res.headers.get("set-cookie") ?? ""
      const token = setCookie.match(/thegrid_session=([^;]*)/)?.[1]
      return { status: res.status, json: await res.json().catch(() => null), token, setCookie }
    }
    const app = { "x-grid-client": "ios" }

    const user = await prisma.user.create({
      data: { name: `Handover ${Date.now().toString(36)}`, pinHash: hashPin("4826") },
    })
    const opened = await call(unlock.POST, { body: { userId: user.id, pin: "4826" }, headers: app })
    expect(opened.status).toBe(200)
    const oldCookie = `thegrid_session=${opened.token}`

    // The old address gives the app its own session token.
    const given = await call(handover.POST, { method: "POST", cookie: oldCookie, headers: app })
    expect(given.status).toBe(200)
    expect(given.json).toEqual({ token: opened.token, userId: user.id })

    // Never to a browser, never without a session.
    const browser = { ...app, origin: "https://itslos.com", "sec-fetch-site": "same-origin" }
    expect((await call(handover.POST, { method: "POST", cookie: oldCookie, headers: browser })).status).toBe(403)
    expect((await call(handover.POST, { method: "POST", cookie: oldCookie })).status).toBe(403)
    expect((await call(handover.POST, { method: "POST", headers: app })).status).toBe(401)

    // The new address takes it and sets the same session as its own cookie.
    const taken = await call(accept.POST, { body: { token: given.json.token }, headers: app })
    expect(taken.status).toBe(200)
    expect(taken.json).toEqual({ success: true, userId: user.id })
    expect(taken.token).toBe(opened.token)
    expect(taken.setCookie).toMatch(/HttpOnly/i)
    const restored = await call(session.GET, { cookie: `thegrid_session=${taken.token}`, headers: app })
    expect(restored.json?.user?.id).toBe(user.id)

    // A browser can't be handed a session, and a made-up or ended one is refused.
    expect((await call(accept.POST, { body: { token: given.json.token }, headers: browser })).status).toBe(403)
    expect((await call(accept.POST, { body: { token: "x".repeat(43) }, headers: app })).status).toBe(401)
    expect((await call(accept.POST, { body: {}, headers: app })).status).toBe(401)
    await call(session.DELETE, { method: "DELETE", cookie: oldCookie, headers: app })
    expect((await call(accept.POST, { body: { token: given.json.token }, headers: app })).status).toBe(401)
    expect((await call(handover.POST, { method: "POST", cookie: oldCookie, headers: app })).status).toBe(401)

    await prisma.user.delete({ where: { id: user.id } })
  },
)
