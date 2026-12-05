import { describe, expect, it } from "vitest"
import {
  effectiveGoogleHealthMetrics,
  googleHealthStepsOnly,
  wearableConnectBlocker,
  type WearableProvider,
} from "@/lib/wearable-sources"

const ALL: WearableProvider[] = ["garmin", "google-health", "strava", "whoop"]
const LABEL: Record<WearableProvider, string> = {
  garmin: "Garmin",
  "google-health": "Google Health",
  strava: "Strava",
  whoop: "Whoop",
}

describe("wearableConnectBlocker", () => {
  it("allows any provider on a profile with nothing connected", () => {
    for (const target of ALL) expect(wearableConnectBlocker(target, [])).toBeNull()
  })

  it("lets Whoop and Google Health coexist in either order", () => {
    expect(wearableConnectBlocker("google-health", ["whoop"])).toBeNull()
    expect(wearableConnectBlocker("whoop", ["google-health"])).toBeNull()
  })

  it("keeps every other pairing mutually exclusive with the existing messages", () => {
    for (const target of ALL) {
      for (const other of ALL) {
        if (other === target) continue
        const pair = [target, other].sort().join("+")
        if (pair === "google-health+whoop") continue
        expect(wearableConnectBlocker(target, [other])).toBe(
          `Disconnect ${LABEL[other]} on this profile before connecting ${LABEL[target]}.`,
        )
      }
    }
  })

  it("does not offer the steps-only pairing to Strava or Garmin profiles", () => {
    expect(wearableConnectBlocker("google-health", ["strava"])).toMatch(/Disconnect Strava/)
    expect(wearableConnectBlocker("google-health", ["garmin"])).toMatch(/Disconnect Garmin/)
  })

  it("still blocks a third source on a Whoop + Google Health profile", () => {
    const both: WearableProvider[] = ["whoop", "google-health"]
    expect(wearableConnectBlocker("garmin", both)).toBe(
      "Disconnect Google Health on this profile before connecting Garmin.",
    )
    expect(wearableConnectBlocker("strava", both)).toBe(
      "Disconnect Google Health on this profile before connecting Strava.",
    )
  })

  it("reports a blocking provider even when an allowed one is also linked", () => {
    expect(wearableConnectBlocker("whoop", ["google-health", "strava"])).toBe(
      "Disconnect Strava on this profile before connecting Whoop.",
    )
    expect(wearableConnectBlocker("google-health", ["whoop", "garmin"])).toBe(
      "Disconnect Garmin on this profile before connecting Google Health.",
    )
  })
})

describe("Google Health steps-only mode", () => {
  const everything = { steps: true, sleep: true, weight: true, vitals: true, cardio: true }

  it("is on exactly when Whoop is connected", () => {
    expect(googleHealthStepsOnly(true)).toBe(true)
    expect(googleHealthStepsOnly(false)).toBe(false)
  })

  it("drops every non-step metric, whatever the caller asked for", () => {
    expect(effectiveGoogleHealthMetrics(everything, true)).toEqual({
      steps: true,
      sleep: false,
      weight: false,
      vitals: false,
      cardio: false,
    })
  })

  it("never turns steps on when the caller left them off", () => {
    expect(effectiveGoogleHealthMetrics({ ...everything, steps: false }, true).steps).toBe(false)
  })

  it("passes the requested metrics through unchanged for a full connection", () => {
    const partial = { steps: true, sleep: true, weight: false, vitals: true, cardio: true }
    expect(effectiveGoogleHealthMetrics(partial, false)).toEqual(partial)
  })
})
