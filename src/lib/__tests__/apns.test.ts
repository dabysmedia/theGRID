import { generateKeyPairSync, verify } from "node:crypto"
import { describe, expect, it } from "vitest"

import {
  apnsConfig,
  apnsConfigured,
  apnsDevice,
  apnsEndpoint,
  apnsPayload,
  isApnsEndpoint,
  isDeadToken,
  parseApnsEndpoint,
  providerToken,
} from "@/lib/notifications/server/apns"
import { noteMessage } from "@/lib/realtime/push-wording"

const TOKEN = "a1".repeat(32)

describe("apnsConfig", () => {
  it("falls back to the Sign in with Apple key and the two app ids", () => {
    const config = apnsConfig({ APPLE_TEAM_ID: "H5RF328A4U", APPLE_SIWA_KEY_ID: "KEY1", APPLE_SIWA_PRIVATE_KEY: "a\\nb" })
    expect(config).toEqual({
      teamId: "H5RF328A4U",
      keyId: "KEY1",
      privateKey: "a\nb",
      bundleIds: ["com.itslos.thegrid", "com.carlosrodriguez.thegrid.dev"],
    })
    expect(apnsConfigured(config)).toBe(true)
  })

  it("prefers the APNs key, and is off without a key", () => {
    const config = apnsConfig({ APPLE_TEAM_ID: "T", APNS_KEY_ID: "P", APNS_PRIVATE_KEY: "x", APPLE_SIWA_KEY_ID: "S", APNS_BUNDLE_IDS: "a.b.c" })
    expect(config.keyId).toBe("P")
    expect(config.bundleIds).toEqual(["a.b.c"])
    expect(apnsConfigured(apnsConfig({ APPLE_TEAM_ID: "T" }))).toBe(false)
  })
})

describe("apnsDevice / endpoints", () => {
  const config = { bundleIds: ["com.itslos.thegrid"] }

  it("accepts a store token and round-trips it through the endpoint", () => {
    const device = apnsDevice({ token: TOKEN.toUpperCase(), environment: "production", bundleId: "com.itslos.thegrid" }, config)
    expect(device).toEqual({ environment: "production", bundleId: "com.itslos.thegrid", token: TOKEN })
    const endpoint = apnsEndpoint(device!)
    expect(endpoint).toBe(`apns:production:com.itslos.thegrid:${TOKEN}`)
    expect(isApnsEndpoint(endpoint)).toBe(true)
    expect(parseApnsEndpoint(endpoint)).toEqual(device)
  })

  it("refuses other apps, bad tokens and unknown environments", () => {
    expect(apnsDevice({ token: TOKEN, environment: "production", bundleId: "com.other.app" }, config)).toBeNull()
    expect(apnsDevice({ token: "not-hex", environment: "production", bundleId: "com.itslos.thegrid" }, config)).toBeNull()
    expect(apnsDevice({ token: TOKEN, environment: "staging", bundleId: "com.itslos.thegrid" }, config)).toBeNull()
    expect(parseApnsEndpoint("https://web.push.apple.com/abc")).toBeNull()
    expect(isApnsEndpoint("https://fcm.googleapis.com/x")).toBe(false)
  })
})

describe("apnsPayload", () => {
  it("puts the alert under aps and the app's data beside it", () => {
    const payload = JSON.parse(apnsPayload({ title: "T", body: "B", threadId: "friends", data: { kind: "friend-request", fromId: "u1" } }))
    expect(payload).toEqual({
      kind: "friend-request",
      fromId: "u1",
      aps: { alert: { title: "T", body: "B" }, sound: "default", "thread-id": "friends" },
    })
  })
})

describe("providerToken", () => {
  it("signs an ES256 token Apple can check, and reuses it", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" })
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString()
    const config = { teamId: "H5RF328A4U", keyId: "ABC123DEFG", privateKey: pem, bundleIds: [] }
    const token = providerToken(config, 1_000_000)
    const [header, claims, signature] = token.split(".")
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "ES256", kid: "ABC123DEFG" })
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ iss: "H5RF328A4U", iat: 1000 })
    const ok = verify("sha256", Buffer.from(`${header}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))
    expect(ok).toBe(true)
    expect(providerToken(config, 1_000_000 + 10 * 60_000)).toBe(token)
    expect(providerToken(config, 1_000_000 + 41 * 60_000)).not.toBe(token)
  })
})

describe("isDeadToken", () => {
  it("forgets uninstalled and foreign tokens, keeps the rest", () => {
    expect(isDeadToken(410, "Unregistered")).toBe(true)
    expect(isDeadToken(400, "BadDeviceToken")).toBe(true)
    expect(isDeadToken(400, "DeviceTokenNotForTopic")).toBe(true)
    expect(isDeadToken(403, "InvalidProviderToken")).toBe(false)
    expect(isDeadToken(429, "TooManyRequests")).toBe(false)
  })
})

describe("noteMessage", () => {
  const from = { id: "u1", name: "Marcel", avatarColor: null, avatarUrl: null }
  const community = { id: "c1", name: "Miami crew" }

  it("words each note like the app's banner, with where a tap goes", () => {
    expect(noteMessage({ kind: "friend-request", from } as never)).toMatchObject({
      title: "Friend request",
      body: "Marcel wants to be friends",
      data: { kind: "friend-request", fromId: "u1" },
    })
    expect(noteMessage({ kind: "friend-accepted", from } as never).body).toBe("Marcel accepted your request")
    expect(noteMessage({ kind: "community-invite", from, community } as never).body).toBe("Marcel invited you to Miami crew")
    expect(noteMessage({ kind: "join-request", from, community } as never).body).toBe("Marcel asked to join Miami crew")
    expect(noteMessage({ kind: "join-approved", community } as never)).toMatchObject({
      title: "Miami crew",
      body: "You’re in Miami crew",
      data: { kind: "join-approved", communityId: "c1" },
    })
  })
})
