import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type ApiFetchModule = typeof import("@/lib/api-fetch")

/** A fetch whose answers the test releases one at a time, in any order. */
function controlledFetch() {
  const pending: { url: string; resolve: (status: number) => void }[] = []
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    return new Promise<Response>((resolve) => {
      pending.push({ url: String(input), resolve: (status) => resolve(new Response(null, { status })) })
    })
  })
  const answer = async (url: string, status: number) => {
    await flush() // a session change sends its request a tick later, after the queue
    const index = pending.findIndex((request) => request.url === url)
    if (index < 0) throw new Error(`no request out for ${url}`)
    const [request] = pending.splice(index, 1)
    request.resolve(status)
    await flush()
  }
  return { fetchMock, pending, answer }
}

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

let api: ApiFetchModule
let store: Map<string, string>
let expired: number
let net: ReturnType<typeof controlledFetch>

function signInAs(id: string | null) {
  if (id) store.set("theGRID_activeUser", JSON.stringify({ id, name: id }))
  else store.delete("theGRID_activeUser")
}

beforeEach(async () => {
  vi.resetModules()
  store = new Map()
  expired = 0
  const target = new EventTarget()
  target.addEventListener("grid:session-expired", () => {
    expired += 1
  })
  vi.stubGlobal("window", target)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  })
  net = controlledFetch()
  vi.stubGlobal("fetch", net.fetchMock)
  api = await import("@/lib/api-fetch")
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("apiFetch and expired sessions", () => {
  it("reports a 401 for the signed-in session", async () => {
    signInAs("carlos")
    const request = api.apiFetch("/api/hub")
    await net.answer("/api/hub", 401)
    await request
    expect(expired).toBe(1)
  })

  it("sends the active profile and the cookie", async () => {
    signInAs("carlos")
    const request = api.apiFetch("/api/hub")
    const [, init] = net.fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(new Headers(init.headers).get("x-user-id")).toBe("carlos")
    expect(init.credentials).toBe("same-origin")
    await net.answer("/api/hub", 200)
    await request
  })

  it("ignores 401s on a signed-out page", async () => {
    signInAs(null)
    const request = api.apiFetch("/api/hub")
    await net.answer("/api/hub", 401)
    await request
    expect(expired).toBe(0)
  })

  it("ignores a 401 that lands after a sign-in, for a request sent before it", async () => {
    signInAs("carlos")
    const stale = api.apiFetch("/api/hub")
    const signIn = api.changeSession(() => fetch("/api/auth/login"))
    await net.answer("/api/auth/login", 200)
    await signIn
    await net.answer("/api/hub", 401)
    await stale
    expect(expired).toBe(0)
  })

  it("ignores a 401 that lands while a sign-in is still out", async () => {
    signInAs("carlos")
    const signIn = api.changeSession(() => fetch("/api/auth/verify"))
    const during = api.apiFetch("/api/hub")
    await net.answer("/api/hub", 401)
    await during
    expect(expired).toBe(0)
    await net.answer("/api/auth/verify", 200)
    await signIn
    expect(expired).toBe(0)
  })

  it("still reports a 401 for a request sent after the sign-in finished", async () => {
    signInAs("carlos")
    const signIn = api.changeSession(() => fetch("/api/auth/login"))
    await net.answer("/api/auth/login", 200)
    await signIn
    const fresh = api.apiFetch("/api/hub")
    await net.answer("/api/hub", 401)
    await fresh
    expect(expired).toBe(1)
  })

  it("ignores a 401 if another profile became active while the request was out", async () => {
    signInAs("carlos")
    const request = api.apiFetch("/api/hub")
    signInAs("marcel")
    await net.answer("/api/hub", 401)
    await request
    expect(expired).toBe(0)
  })

  it("ignores a 401 if another tab changed the session while the request was out", async () => {
    signInAs("carlos")
    const request = api.apiFetch("/api/hub")
    api.markSessionChanged()
    await net.answer("/api/hub", 401)
    await request
    expect(expired).toBe(0)
  })

  it("reportSessionExpired only speaks for a signed-in device", () => {
    signInAs(null)
    api.reportSessionExpired()
    expect(expired).toBe(0)
    signInAs("carlos")
    api.reportSessionExpired()
    expect(expired).toBe(1)
  })
})

describe("changeSession", () => {
  it("runs session changes one at a time, in order", async () => {
    const signOut = api.changeSession(() => fetch("/api/users/session"))
    const signIn = api.changeSession(() => fetch("/api/auth/login"))
    await flush()
    // The sign-in waits: the sign-out's answer would otherwise clear the cookie it sets.
    expect(net.pending.map((request) => request.url)).toEqual(["/api/users/session"])
    await net.answer("/api/users/session", 200)
    expect(net.pending.map((request) => request.url)).toEqual(["/api/auth/login"])
    await net.answer("/api/auth/login", 200)
    await Promise.all([signOut, signIn])
  })

  it("keeps going after a change that fails", async () => {
    const failed = api.changeSession(() => Promise.reject(new Error("offline")))
    await expect(failed).rejects.toThrow("offline")
    const next = api.changeSession(() => fetch("/api/auth/login"))
    await net.answer("/api/auth/login", 200)
    await expect(next).resolves.toBeInstanceOf(Response)
    expect(api.isSessionCurrent(api.sessionGeneration())).toBe(true)
  })

  it("tells readers whether their answer is still about the current session", async () => {
    const sentAt = api.sessionGeneration()
    expect(api.isSessionCurrent(sentAt)).toBe(true)
    const change = api.changeSession(() => fetch("/api/auth/login"))
    expect(api.isSessionCurrent(api.sessionGeneration())).toBe(false)
    let settled = false
    const waiting = api.sessionSettled().then(() => {
      settled = true
    })
    await flush()
    expect(settled).toBe(false)
    await net.answer("/api/auth/login", 200)
    await change
    await waiting
    expect(settled).toBe(true)
    expect(api.isSessionCurrent(sentAt)).toBe(false)
    expect(api.isSessionCurrent(api.sessionGeneration())).toBe(true)
  })
})
