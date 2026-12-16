/**
 * Push notifications on this iPhone, through Apple's push service (APNs). The server sends them:
 * the reminders chosen in Settings → Alerts, and friend requests, invites and join requests while
 * the app is closed (when it's open, the live banner shows those instead).
 *
 * This file asks iOS for permission (once, by itself; after that only from Settings), and hands the
 * phone's push token to the server for the signed-in profile. Signing out takes it back, so the
 * next person on this phone doesn't get the last one's notifications.
 *
 * The token's environment (development for the dev build, production for TestFlight and the store)
 * and the bundle id come from the installed app itself, never from config an update could change.
 */
import AsyncStorage from "@react-native-async-storage/async-storage"
import * as Application from "expo-application"
import * as Device from "expo-device"
import * as Notifications from "expo-notifications"
import { Platform } from "react-native"

import { apiJson } from "~/api/client"

export const PUSH_DEVICES_PATH = "/api/push/devices"

/** Set once the app has asked by itself; after that, only Settings asks. */
const ASKED_KEY = "theGRID_pushAsked"
/** What was last sent: `{ userId, token, at }`. */
const SENT_KEY = "theGRID_pushSent"
/** The server hears again at least daily, so a token it dropped comes back. */
const RESEND_MS = 24 * 60 * 60_000

export type PushPermission = "granted" | "undetermined" | "denied" | "unavailable"

type Sent = { userId: string; token: string; at: number }

/** Friends and communities: shown by the live banner while the app is open. */
export const SOCIAL_KINDS = new Set(["friend-request", "friend-accepted", "community-invite", "join-request", "join-approved"])

function supported(): boolean {
  return Platform.OS === "ios" && Device.isDevice
}

export async function pushPermission(): Promise<PushPermission> {
  if (!supported()) return "unavailable"
  try {
    const status = await Notifications.getPermissionsAsync()
    if (status.granted) return "granted"
    return status.canAskAgain ? "undetermined" : "denied"
  } catch {
    return "unavailable"
  }
}

/** Shows iOS's permission sheet (iOS shows it only once; later calls just answer). */
export async function askPushPermission(): Promise<PushPermission> {
  if (!supported()) return "unavailable"
  await AsyncStorage.setItem(ASKED_KEY, "1")
  const status = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  })
  if (status.granted) return "granted"
  return status.canAskAgain ? "undetermined" : "denied"
}

/** The first time a profile is signed in on this phone, the app asks by itself, once. */
export async function askPushOnce(): Promise<PushPermission> {
  const now = await pushPermission()
  if (now !== "undetermined") return now
  if (await AsyncStorage.getItem(ASKED_KEY)) return now
  return askPushPermission()
}

async function readSent(): Promise<Sent | null> {
  try {
    const raw = await AsyncStorage.getItem(SENT_KEY)
    return raw ? (JSON.parse(raw) as Sent) : null
  } catch {
    return null
  }
}

/**
 * Hands this phone's push token to the server for `userId`: when it's new, the profile changed, or
 * a day has passed (or `force`). Needs permission; never asks. Never throws: false when nothing
 * was sent (no permission, offline, or a server without push yet), and the next launch tries again.
 */
export async function registerPushDevice(userId: string, options: { force?: boolean } = {}): Promise<boolean> {
  try {
    if ((await pushPermission()) !== "granted") return false
    const [{ data }, environment] = await Promise.all([
      Notifications.getDevicePushTokenAsync(),
      Application.getIosPushNotificationServiceEnvironmentAsync(),
    ])
    const token = String(data)
    const last = await readSent()
    if (!options.force && last && last.userId === userId && last.token === token && Date.now() - last.at < RESEND_MS) {
      return true
    }
    await apiJson(PUSH_DEVICES_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        platform: "ios",
        environment: environment === "production" ? "production" : "development",
        bundleId: Application.applicationId ?? null,
        appVersion: Application.nativeApplicationVersion ?? null,
        deviceName: Device.modelName ?? null,
      }),
    })
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify({ userId, token, at: Date.now() } satisfies Sent))
    return true
  } catch (error) {
    console.warn("[push] could not register this iPhone", error)
    return false
  }
}

/** At sign-out (while the session still works): the server forgets this phone's token. */
export async function unregisterPushDevice(): Promise<void> {
  const last = await readSent()
  await AsyncStorage.removeItem(SENT_KEY).catch(() => {})
  if (!last) return
  try {
    await apiJson(PUSH_DEVICES_PATH, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: last.token }),
    })
  } catch {
    // Offline: the server drops the token when the next profile signs in here, or Apple retires it.
  }
}
