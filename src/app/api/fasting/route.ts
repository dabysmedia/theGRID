/**
 * The hub's fasting tracker (src/lib/fasting-server.ts). Every method answers
 * with the whole state, as GET does: the plan and the last weeks of fasts.
 *
 *   GET                                         the state (writing down what the schedule did since)
 *   POST   { action: "start", startedAt? }      start a fast, now or earlier; the schedule runs from it
 *   POST   { action: "end", endedAt? }          end the fast under way; its eating window opens
 *   POST   { action: "resume" }                 still fasting: the last fast goes on past its goal
 *   POST   { action: "stop" }                   stop the schedule (a fast under way ends now)
 *   PUT    { fastHours }                        a new ratio (fast hours of 24)
 *   PATCH  { id, startedAt?, endedAt? }         move a fast's start or end
 *   DELETE ?id=                                 remove a fast logged by mistake
 *
 * Times are ISO strings or epoch ms. The web's older timer keeps its own
 * route (/api/notifications/fasting-profile) and is untouched.
 */
import { NextRequest, NextResponse } from "next/server"

import { resolveUserId, UserError } from "@/lib/current-user"
import {
  deleteFast,
  editFast,
  endFast,
  FastingError,
  fastingPayload,
  parseInstant,
  resumeFast,
  setFastingPlan,
  startFast,
  stopFasting,
} from "@/lib/fasting-server"

function failure(error: unknown, label: string) {
  if (error instanceof UserError || error instanceof FastingError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  console.error(`[fasting ${label}]`, error)
  return NextResponse.json({ error: "Could not update fasting." }, { status: 500 })
}

async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {}
  } catch {
    throw new FastingError("Send the change as JSON.")
  }
}

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json(await fastingPayload(userId))
  } catch (error) {
    return failure(error, "GET")
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await readBody(req)
    const now = Date.now()
    switch (body.action) {
      case "start":
        await startFast(userId, now, parseInstant(body.startedAt, "start"))
        break
      case "end":
        await endFast(userId, now, parseInstant(body.endedAt, "end"))
        break
      case "resume":
        await resumeFast(userId, now)
        break
      case "stop":
        await stopFasting(userId, now)
        break
      default:
        throw new FastingError("Unknown fasting action.")
    }
    return NextResponse.json(await fastingPayload(userId, now))
  } catch (error) {
    return failure(error, "POST")
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await readBody(req)
    const now = Date.now()
    await setFastingPlan(userId, now, body.fastHours)
    return NextResponse.json(await fastingPayload(userId, now))
  } catch (error) {
    return failure(error, "PUT")
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await readBody(req)
    const id = typeof body.id === "string" ? body.id : ""
    if (!id) throw new FastingError("Which fast?")
    const now = Date.now()
    await editFast(userId, now, id, {
      startedAt: parseInstant(body.startedAt, "start"),
      endedAt: parseInstant(body.endedAt, "end"),
    })
    return NextResponse.json(await fastingPayload(userId, now))
  } catch (error) {
    return failure(error, "PATCH")
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const id = new URL(req.url).searchParams.get("id") ?? ""
    if (!id) throw new FastingError("Which fast?")
    await deleteFast(userId, id)
    return NextResponse.json(await fastingPayload(userId))
  } catch (error) {
    return failure(error, "DELETE")
  }
}
