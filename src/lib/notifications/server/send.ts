import "server-only"

import { prisma } from "@/lib/prisma"
import { apnsConfigured, isApnsEndpoint, parseApnsEndpoint, sendApns, type ApnsDevice, type ApnsMessage } from "./apns"
import { configureVapid, webpush } from "./vapid"
import type { NotificationKey } from "../catalog"

export interface PushPayload {
  /** Notification title (short, < 50 chars) */
  title: string
  /** Body text (single line, < 120 chars works best on iOS) */
  body: string
  /** Target URL when the user taps. Relative ("/?expand=calories") or absolute. */
  url?: string
  /** Icon path for browsers; defaults to the app icon */
  icon?: string
  /** Used to coalesce repeated notifications of the same kind */
  tag?: string
  /** Logical type so the SW / client analytics can react */
  type?: NotificationKey | "test"
}

export interface SendResult {
  successCount: number
  failureCount: number
}

type Subscription = { endpoint: string; p256dh: string; auth: string }

const DEFAULT_ICON = "/icons/thegrid.png"

/**
 * Push `payload` to every active subscription belonging to `userId`: browsers by web push, the
 * iPhone app by Apple push (./apns.ts). Each needs its own keys; one missing doesn't stop the other.
 *
 * Subscriptions the push service says are gone for good (404/410 from web push, a dead token from
 * Apple) are deleted.
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<SendResult> {
  const subs = await prisma.pushSubscription.findMany({ where: { userId } })
  if (subs.length === 0) return { successCount: 0, failureCount: 0 }

  const web = subs.filter((sub) => !isApnsEndpoint(sub.endpoint))
  const phones = subs.flatMap((sub) => {
    const device = parseApnsEndpoint(sub.endpoint)
    return device ? [{ endpoint: sub.endpoint, device }] : []
  })

  const [webResult, phoneResult] = await Promise.all([
    sendWebPush(web, payload),
    sendToPhones(phones, {
      title: payload.title,
      body: payload.body,
      threadId: payload.type ?? undefined,
      data: { type: payload.type ?? null, url: payload.url ?? "/" },
    }),
  ])

  const dead = [...webResult.dead, ...phoneResult.dead]
  const used = [...webResult.used, ...phoneResult.used]
  if (dead.length > 0) await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: dead } } })
  if (used.length > 0) {
    await prisma.pushSubscription.updateMany({ where: { endpoint: { in: used } }, data: { lastUsedAt: new Date() } })
  }

  return {
    successCount: webResult.successCount + phoneResult.successCount,
    failureCount: webResult.failureCount + phoneResult.failureCount,
  }
}

/**
 * Apple push only, to each profile's iPhones: what browsers already learn another way (the live
 * banner on an open page), such as a friend request. Never throws.
 */
export async function sendAppPushToUsers(userIds: string[], message: ApnsMessage): Promise<SendResult> {
  try {
    if (userIds.length === 0 || !apnsConfigured()) return { successCount: 0, failureCount: 0 }
    const subs = await prisma.pushSubscription.findMany({
      where: { userId: { in: userIds }, endpoint: { startsWith: "apns:" } },
      select: { endpoint: true },
    })
    const phones = subs.flatMap((sub) => {
      const device = parseApnsEndpoint(sub.endpoint)
      return device ? [{ endpoint: sub.endpoint, device }] : []
    })
    const result = await sendToPhones(phones, message)
    if (result.dead.length > 0) await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: result.dead } } })
    if (result.used.length > 0) {
      await prisma.pushSubscription.updateMany({ where: { endpoint: { in: result.used } }, data: { lastUsedAt: new Date() } })
    }
    return { successCount: result.successCount, failureCount: result.failureCount }
  } catch (err) {
    console.error("[push] app push failed", err)
    return { successCount: 0, failureCount: 0 }
  }
}

type Outcome = SendResult & { dead: string[]; used: string[] }

const none = (): Outcome => ({ successCount: 0, failureCount: 0, dead: [], used: [] })

async function sendWebPush(subs: Subscription[], payload: PushPayload): Promise<Outcome> {
  const out = none()
  if (subs.length === 0) return out
  const config = configureVapid()
  if (!config.ok) {
    console.error("[push] VAPID not configured:", config.error)
    return out
  }

  const payloadString = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? "/",
    icon: payload.icon ?? DEFAULT_ICON,
    tag: payload.tag,
    type: payload.type ?? null,
  })

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payloadString,
          { TTL: 60 * 60 * 24 },
        )
        out.successCount += 1
        out.used.push(sub.endpoint)
      } catch (err: unknown) {
        out.failureCount += 1
        const status =
          err && typeof err === "object" && "statusCode" in err ? (err as { statusCode?: number }).statusCode : undefined
        if (status === 404 || status === 410) {
          out.dead.push(sub.endpoint)
        } else {
          console.error("[push] send failed", status, err)
        }
      }
    }),
  )
  return out
}

async function sendToPhones(phones: { endpoint: string; device: ApnsDevice }[], message: ApnsMessage): Promise<Outcome> {
  const out = none()
  if (phones.length === 0 || !apnsConfigured()) return out
  const results = await sendApns(
    phones.map((p) => p.device),
    message,
  )
  for (const result of results) {
    const endpoint = phones.find((p) => p.device === result.device)?.endpoint
    if (!endpoint) continue
    if (result.ok) {
      out.successCount += 1
      out.used.push(endpoint)
    } else {
      out.failureCount += 1
      if (result.dead) out.dead.push(endpoint)
    }
  }
  return out
}
