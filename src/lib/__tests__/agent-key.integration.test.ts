import { expect, it } from "vitest"
import { NextRequest } from "next/server"

const enabled = process.env.AGENT_KEY_INTEGRATION === "1" && !!process.env.DATABASE_PATH

function request(path: string, method: string, headers?: HeadersInit, body?: object) {
  const requestHeaders = new Headers(headers)
  if (body) requestHeaders.set("Content-Type", "application/json")
  return new NextRequest("http://localhost" + path, {
    method,
    headers: requestHeaders,
    body: body ? JSON.stringify(body) : undefined,
  })
}

it.skipIf(!enabled)("keeps personal keys private and limits HTTP and MCP to the issuing profile", async () => {
  const { prisma } = await import("@/lib/prisma")
  const keys = await import("@/app/api/agent/key/route")
  const act = await import("@/app/api/agent/act/route")
  const mcp = await import("@/app/api/agent/mcp/route")
  const calories = await import("@/app/api/calories/route")
  const community = await import("@/app/api/community/route")
  const { GET: readExport } = await import("@/app/api/agent/json/[range]/route")
  const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

  const first = await prisma.user.create({ data: { name: "Agent fixture one", timeZone: "UTC" } })
  const second = await prisma.user.create({ data: { name: "Agent fixture two", timeZone: "UTC" } })
  const keyRoute = "/api/agent/key"
  const actRoute = "/api/agent/act"
  const cookie = async (userId: string) => ({
    Cookie: `${USER_SESSION_COOKIE}=${(await createUserSession(userId)).token}`,
  })

  try {
    const firstCookie = await cookie(first.id)
    const secondCookie = await cookie(second.id)
    const issue = await keys.POST(request(keyRoute, "POST", firstCookie))
    expect(issue.status).toBe(200)
    expect(issue.headers.get("cache-control")).toBe("private, no-store")
    const { key, status } = await issue.json()
    expect(key).toMatch(/^grid_[\w-]{43}$/)
    expect(await (await keys.GET(request(keyRoute, "GET", firstCookie))).json()).toEqual({ status })
    expect(await (await keys.GET(request(keyRoute, "GET", secondCookie))).json()).toEqual({ status: null })
    expect((await prisma.agentApiKey.findUniqueOrThrow({ where: { userId: first.id } })).keyHash).not.toContain(key)

    const bearer = { Authorization: `Bearer ${key}` }
    expect((await keys.POST(request(keyRoute, "POST", bearer))).status).toBe(401)
    expect((await keys.POST(request(keyRoute, "POST", { ...firstCookie, "x-user-id": second.id }))).status).toBe(403)
    expect((await act.POST(request(actRoute, "POST", bearer, { user: second.id, op: "day" }))).status).toBe(403)
    expect((await community.GET(request("/api/community", "GET", { ...secondCookie, ...bearer }))).status).toBe(403)

    const date = "2026-11-30"
    const secondEntry = await prisma.calorieEntry.create({
      data: { userId: second.id, date: new Date(date + "T12:00:00Z"), mealType: "lunch", description: "Separate meal", calories: 99 },
    })
    const ops = [
      { op: "users" },
      { op: "log.add", date, name: "Connector meal", kcal: 325 },
      { op: "workout.add", date, name: "Connector workout", exercises: [{ name: "Squat", sets: [[100, 5]] }] },
      { op: "log.update", id: secondEntry.id, kcal: 1 },
    ]
    const batch = await act.POST(request(actRoute, "POST", { ...secondCookie, ...bearer }, { ops }))
    expect(batch.status).toBe(200)
    const result = await batch.json()
    expect(result.user.id).toBe(first.id)
    expect(result.results[0].users).toEqual([{ id: first.id, name: first.name }])
    expect(result.results.map((op: { ok: boolean }) => op.ok)).toEqual([true, true, true, false])
    expect(await prisma.calorieEntry.count({ where: { userId: first.id, description: "Connector meal" } })).toBe(1)
    expect(await prisma.workoutSession.count({ where: { userId: first.id, name: "Connector workout" } })).toBe(1)
    expect((await prisma.calorieEntry.findUniqueOrThrow({ where: { id: secondEntry.id } })).calories).toBe(99)

    const exportPath = "/api/agent/json/" + date
    const snapshot = await readExport(request(exportPath, "GET", bearer), { params: Promise.resolve({ range: date }) })
    expect(snapshot.headers.get("Cache-Control")).toBe("private, no-store")
    expect(await snapshot.json()).toMatchObject({ _meta: { profileName: first.name } })
    const rows = await calories.GET(request("/api/calories?date=" + date, "GET", bearer))
    const serializedRows = await rows.text()
    expect(serializedRows).toContain("Connector meal")
    expect(serializedRows).not.toContain("Separate meal")

    const mcpRoute = "/api/agent/mcp"
    const mcpHeaders = { ...bearer, Accept: "application/json, text/event-stream" }
    const rpc = (method: string, params: object = {}) =>
      mcp.POST(request(mcpRoute, "POST", mcpHeaders, { jsonrpc: "2.0", id: 1, method, params }))
    const initialize = await rpc("initialize", {
      protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "fixture", version: "1" },
    })
    expect(initialize.status).toBe(200)
    expect(await initialize.json()).toMatchObject({ result: { serverInfo: { name: "theGRID" } } })
    const list = await rpc("tools/list")
    expect((await list.json()).result.tools.map((tool: { name: string }) => tool.name))
      .toEqual(["tracking_commands", "tracking_batch", "tracking_history", "tracking_api"])
    const history = await rpc("tools/call", { name: "tracking_history", arguments: { range: date } })
    const contents = (await history.json()).result.content[0].text
    expect(contents).toContain("Connector meal")
    expect(contents).not.toContain("Separate meal")
    const call = await rpc("tools/call", {
      name: "tracking_api", arguments: { resource: "goals", method: "POST", body: { category: "steps", target: 10000, unit: "steps" } },
    })
    expect((await call.json()).result.isError).toBe(false)
    expect(await prisma.goal.count({ where: { userId: first.id, target: 10000 } })).toBe(1)

    const replaced = await (await keys.POST(request(keyRoute, "POST", firstCookie))).json()
    expect(replaced.key).not.toBe(key)
    expect((await rpc("tools/list")).status).toBe(401)
    expect((await calories.GET(request("/api/calories", "GET", { ...secondCookie, ...bearer }))).status).toBe(401)
    expect((await keys.DELETE(request(keyRoute, "DELETE", firstCookie))).status).toBe(200)
    expect((await act.POST(request(actRoute, "POST", { Authorization: `Bearer ${replaced.key}` }, { op: "day" }))).status).toBe(401)
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [first.id, second.id] } } })
    await prisma.$disconnect()
  }
})
