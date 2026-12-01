import "server-only"

import { UserError } from "@/lib/current-user"
import { agentTodayKey } from "@/lib/agent/timezone"
import { agentActCatalog } from "@/lib/agent/act/catalog"
import { dailyHandlers } from "@/lib/agent/act/daily"
import { nutritionHandlers } from "@/lib/agent/act/nutrition"
import { ActError, opsNeedUser, parseActRequest, type ActOp } from "@/lib/agent/act/parse"
import type { ActContext, ActFn, ActUser } from "@/lib/agent/act/types"
import { listActUsers, resolveActUser } from "@/lib/agent/act/users"
import { workoutHandlers } from "@/lib/agent/act/workouts"

const HANDLERS: Record<string, ActFn> = {
  ...nutritionHandlers,
  ...dailyHandlers,
  ...workoutHandlers,
  help: async () => ({ doc: agentActCatalog() }),
  users: async () => listActUsers(),
}

async function runOp(index: number, op: ActOp, ctx: ActContext | null) {
  const handler = HANDLERS[op.op]
  if (!handler) {
    return {
      i: index,
      op: op.op,
      ok: false,
      error: `Unknown op "${op.op}". GET /api/agent/act for the command list.`,
    }
  }
  try {
    const data = await handler(op.args, ctx)
    return { i: index, op: op.op, ok: true as const, ...data }
  } catch (error) {
    if (error instanceof ActError || error instanceof UserError) {
      return { i: index, op: op.op, ok: false as const, error: error.message }
    }
    console.error("[agent/act]", op.op, error)
    return { i: index, op: op.op, ok: false as const, error: "That op failed." }
  }
}

export async function runAgentAct(body: unknown, keyOwner?: ActUser) {
  const parsed = parseActRequest(body)
  const named = Boolean(parsed.user)
  if (keyOwner && parsed.user && parsed.user !== keyOwner.id &&
      parsed.user.toLowerCase() !== keyOwner.name.trim().toLowerCase()) {
    throw new ActError("This key can only access its own profile.", 403)
  }
  const profile = keyOwner ?? (parsed.user || opsNeedUser(parsed.ops) ? await resolveActUser(parsed.user) : null)
  const now = new Date()
  const ctx: ActContext | null = profile
    ? { user: profile, today: agentTodayKey(now, profile.timeZone), now }
    : null

  const results = []
  for (let index = 0; index < parsed.ops.length; index++) {
    const op = parsed.ops[index]!
    if (keyOwner && op.op === "users") {
      results.push({ i: index, op: op.op, ok: true, users: [{ id: keyOwner.id, name: keyOwner.name }] })
    } else if (keyOwner && op.op.endsWith(".del")) {
      results.push({ i: index, op: op.op, ok: false, error: "Personal agent keys cannot delete entries." })
    } else {
      results.push(await runOp(index, op, ctx))
    }
  }

  return {
    ...(profile ? { user: { id: profile.id, name: profile.name } } : {}),
    ...(profile && !named && !keyOwner ? { userDefaulted: true } : {}),
    ok: results.every((result) => result.ok),
    results,
  }
}
