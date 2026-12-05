import { NextRequest, NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { resolveUserId, UserError } from "@/lib/current-user"
import { prisma } from "@/lib/prisma"
import { accessToken, encryptKey, GarminError } from "@/lib/garmin/client"
import { syncGarmin } from "@/lib/garmin/sync"
import { wearableConnectBlocker } from "@/lib/wearable-sources"

const headers = { "Cache-Control": "private, no-store" }
async function handle(req: NextRequest, action: (id: string) => Promise<unknown>) {
  try {
    return NextResponse.json(await action(await resolveUserId(req)), { headers })
  } catch (err) {
    const known = err instanceof GarminError || err instanceof UserError
    return NextResponse.json(
      { error: known ? err.message : "Garmin connection failed. Try again later." },
      {
        headers,
        status: err instanceof UserError ? err.status : err instanceof GarminError ? 422 : 503,
      },
    )
  }
}
export function GET(req: NextRequest) {
  return handle(req, async (userId) => {
    const row = await prisma.garminConnection.findUnique({
      where: { userId },
      select: { lastSyncAt: true, lastError: true },
    })
    return { connected: !!row, ...row }
  })
}
export function POST(req: NextRequest) {
  return handle(req, async (userId) => {
    const body = await req.json().catch(() => null)
    if (body?.action === "sync") {
      await syncGarmin(userId)
      return { success: true }
    }
    const key = typeof body?.key === "string" ? body.key.trim() : ""
    if (!key || key.length > 8192 || /[^!-~]/.test(key))
      throw new UserError("Enter a Garmin Personal API key.", 400)
    await accessToken(key)
    const encryptedKey = await encryptKey(key, userId)
    const keyHash = createHash("sha256").update(key).digest("hex")
    await prisma.$transaction(async (tx) => {
      const linked = await tx.user.findUnique({
        where: { id: userId },
        select: {
          googleHealthConnection: { select: { userId: true } },
          stravaConnection: { select: { userId: true } },
          whoopConnection: { select: { userId: true } },
        },
      })
      const blocked = wearableConnectBlocker("garmin", [
        ...(linked?.googleHealthConnection ? (["google-health"] as const) : []),
        ...(linked?.stravaConnection ? (["strava"] as const) : []),
        ...(linked?.whoopConnection ? (["whoop"] as const) : []),
      ])
      if (blocked) throw new UserError(blocked, 409)
      const owner = await tx.garminConnection.findUnique({
        where: { keyHash },
        select: { userId: true },
      })
      if (owner && owner.userId !== userId)
        throw new UserError("This key is connected to another profile.", 409)
      await tx.garminConnection.upsert({
        where: { userId },
        create: { userId, keyHash, encryptedKey },
        update: { keyHash, encryptedKey, lastError: null, lastSyncAt: null },
      })
    })
    return { connected: true }
  })
}
export function DELETE(req: NextRequest) {
  return handle(req, async (userId) => {
    await prisma.garminConnection.deleteMany({ where: { userId } })
    return { connected: false }
  })
}
