import { NextRequest, NextResponse } from "next/server"

import { resolveSignedInUserId, UserError } from "@/lib/current-user"
import { apnsDevice, apnsEndpoint, APNS_PREFIX } from "@/lib/notifications/server/apns"
import { ensureDefaultPreferences } from "@/lib/notifications/server/dispatch"
import { prisma } from "@/lib/prisma"

/**
 * The iPhone app's push token for the signed-in profile (Apple push, see
 * src/lib/notifications/server/apns.ts). Kept with the browsers' web push subscriptions, so the
 * reminders chosen in Settings → Alerts reach the phone too.
 *
 * POST   { token, environment: "production" | "development", bundleId, appVersion?, deviceName? }
 *        One token belongs to one profile: a phone that signs in as someone else moves to them.
 * DELETE { token }   at sign-out, so the next person on the phone doesn't get these.
 */

type Body = { token?: unknown; environment?: unknown; bundleId?: unknown; appVersion?: unknown; deviceName?: unknown }

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null
}

function fail(e: unknown, what: string) {
  if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
  console.error(`[push devices] ${what}`, e)
  return NextResponse.json({ error: `Could not ${what} this device.` }, { status: 500 })
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveSignedInUserId(req)
    const body = ((await req.json().catch(() => null)) ?? {}) as Body
    const device = apnsDevice(body)
    if (!device) return NextResponse.json({ error: "Not a push token this server sends to." }, { status: 400 })
    const endpoint = apnsEndpoint(device)
    const label = ["theGRID iOS", text(body.appVersion, 20), text(body.deviceName, 60)].filter(Boolean).join(" · ")

    await prisma.$transaction([
      // The same phone under another environment or app (a reinstall from TestFlight over the dev build).
      prisma.pushSubscription.deleteMany({
        where: { endpoint: { startsWith: APNS_PREFIX, endsWith: `:${device.token}`, not: endpoint } },
      }),
      prisma.pushSubscription.upsert({
        where: { endpoint },
        create: { userId, endpoint, p256dh: "", auth: "", userAgent: label },
        update: { userId, userAgent: label, lastUsedAt: new Date() },
      }),
    ])
    await ensureDefaultPreferences(userId)
    return NextResponse.json({ success: true })
  } catch (e) {
    return fail(e, "register")
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveSignedInUserId(req)
    const body = ((await req.json().catch(() => null)) ?? {}) as Body
    const token = typeof body.token === "string" ? body.token.trim().toLowerCase() : ""
    if (!/^[0-9a-f]{32,400}$/.test(token)) return NextResponse.json({ error: "token required" }, { status: 400 })
    await prisma.pushSubscription.deleteMany({
      where: { userId, endpoint: { startsWith: APNS_PREFIX, endsWith: `:${token}` } },
    })
    return NextResponse.json({ success: true })
  } catch (e) {
    return fail(e, "remove")
  }
}
