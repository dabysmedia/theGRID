import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { z } from "zod"
import { AgentAccessError } from "@/lib/agent/access"
import { agentActCatalog } from "@/lib/agent/act/catalog"
import { runAgentAct } from "@/lib/agent/act/dispatch"
import { ActError } from "@/lib/agent/act/parse"
import { agentBaseFromRequest } from "@/lib/agent/base-url"
import { exportRangeForAgent } from "@/lib/agent/export-profile"
import { authenticatePersonalKey, personalKeyFromRequest } from "@/lib/agent/personal-key"
import { resolveAgentRange } from "@/lib/agent/ranges"
import { agentTodayKey, resolveAgentTimezone } from "@/lib/agent/timezone"
import { callTrackingRoute } from "@/lib/agent/tracking-handlers"
import { trackingRoutes } from "@/lib/agent/tracking-routes"

const privateHeaders = { "Cache-Control": "private, no-store" }

function toolResult(value: unknown, isError = false) {
  return { content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value) }], isError }
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: "POST" } })
}

export { methodNotAllowed as GET, methodNotAllowed as DELETE }

export async function POST(req: Request) {
  const origin = req.headers.get("origin")
  if (origin && origin !== agentBaseFromRequest(req)) {
    return Response.json({ error: "Origin not allowed." }, { status: 403, headers: privateHeaders })
  }

  try {
    const key = personalKeyFromRequest(req)
    if (!key) throw new AgentAccessError("A personal agent key is required.", 401)
    const owner = await authenticatePersonalKey(key)
    const server = new McpServer({ name: "theGRID", version: "1.0.0" })

    server.registerTool("tracking_commands", {
      description: "List the commands for reading and logging food, workouts, steps, sleep, water, body weight, habits, journal and other tracking data.",
      annotations: { readOnlyHint: true },
    }, () => toolResult(agentActCatalog() + "\nTracking API resources (tracking_api):\n" +
      Object.entries(trackingRoutes).map(([route, methods]) => `- ${methods} ${route}`).join("\n")))

    server.registerTool("tracking_batch", {
      description: "Run theGRID tracking commands on the connected profile. Call tracking_commands for supported ops and fields. Use day or log.list to check existing entries before writing.",
      inputSchema: {
        ops: z.array(z.object({ op: z.string() }).passthrough()).min(1).max(30)
          .describe('Ordered commands, e.g. [{"op":"day","date":"today"}]'),
      },
    }, async ({ ops }) => {
      try {
        const result = await runAgentAct({ ops }, owner)
        return toolResult(result, !result.ok)
      } catch (error) {
        if (error instanceof ActError) return toolResult({ error: error.message }, true)
        throw error
      }
    })

    server.registerTool("tracking_history", {
      description: "Read the connected profile’s tracking history and totals for a date or range.",
      annotations: { readOnlyHint: true },
      inputSchema: {
        range: z.string().max(32).default("7d")
          .describe("Examples: today, 7d, 30d, YYYY-MM-DD, YYYY-MM-DD..YYYY-MM-DD"),
      },
    }, async ({ range }) => {
      const today = agentTodayKey(new Date(), owner.timeZone)
      const window = resolveAgentRange(range, today, resolveAgentTimezone(owner.timeZone))
      if (!window) return toolResult({ error: "Unknown date or range." }, true)
      return toolResult(await exportRangeForAgent(owner.id, window))
    })

    server.registerTool("tracking_api", {
      description: "Read or update a tracking resource on the connected profile. Use tracking_commands to list resources and supported HTTP methods. Defaults to GET.",
      inputSchema: {
        resource: z.string().max(240).describe("Resource path without /api/, e.g. goals, vitals, or workout-plans. Supply actual IDs for [id]."),
        method: z.enum(["GET", "POST", "PUT", "PATCH"]).default("GET"),
        query: z.record(z.string(), z.string()).optional().describe("URL parameters, e.g. date=2026-11-30"),
        body: z.record(z.string(), z.unknown()).optional().describe("JSON fields for a write, e.g. {category:'steps',target:10000,unit:'steps'} when creating a goal"),
      },
    }, async ({ resource, method, query, body }) => {
      const res = await callTrackingRoute(`Bearer ${key}`, resource, method, query, body)
      return toolResult({ status: res.status, data: await res.json() }, !res.ok)
    })

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    await server.connect(transport)
    try {
      const result = await transport.handleRequest(req)
      result.headers.set("Cache-Control", privateHeaders["Cache-Control"])
      return result
    } finally {
      await server.close()
    }
  } catch (error) {
    if (error instanceof AgentAccessError) {
      return Response.json({ error: error.message }, {
        status: error.status,
        headers: { ...privateHeaders, "WWW-Authenticate": 'Bearer realm="theGRID"' },
      })
    }
    console.error("[api/agent/mcp] Request failed", error instanceof Error ? error.name : "Unknown error")
    return Response.json({ error: "Could not complete the connector request." }, { status: 500, headers: privateHeaders })
  }
}
